import { createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { AuthResZ, DEV_OTP_CODE, GoogleAuthZ, OtpRequestResZ, OtpRequestZ, OtpVerifyZ } from '@callmate/shared';
import { audit, userActor } from '../../lib/audit';
import { AppError, badRequest } from '../../lib/errors';
import { typed } from '../../lib/route';
import { DEFAULT_SETTINGS, loadMe } from '../me/service';
import { sendOtpSms } from './sms';

const OTP_TTL_SEC = 5 * 60;
const OTP_MAX_ATTEMPTS = 5;
/** Until the user sets a name (PATCH /v1/me), the assistant introduces itself on behalf of this. */
const DEFAULT_DISPLAY_NAME = 'Callmate user';

export async function authRoutes(app: FastifyInstance) {
  const r = typed(app);
  const { prisma, config } = app.ctx;
  /**
   * The user id behind the optional `Authorization: Bearer` header on an otherwise public auth route.
   * User tokens live in the `user` JWT namespace, so they must be verified through `app.jwt.user` —
   * `request.jwtVerify()` is not decorated once namespaces are in play.
   */
  const pendingLinkUserId = (req: { headers: { authorization?: string } }): string | null => {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) return null;
    try {
      const decoded = app.jwt.user.verify<{ sub?: string; role?: string }>(header.slice(7));
      return decoded.role === 'user' && decoded.sub ? decoded.sub : null;
    } catch {
      return null; // Expired or foreign token: treat the request as unauthenticated.
    }
  };
  const hashCode = (requestId: string, code: string) => createHmac('sha256', config.JWT_SECRET).update(`${requestId}:${code}`).digest('hex');
  const demoOtpCode = config.OTP_DEMO_CODE || DEV_OTP_CODE;
  const demoPhones = new Set(
    (config.OTP_DEMO_PHONES ?? '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean),
  );
  const isSmsConfigured = Boolean(
    config.AWS_ACCESS_KEY_ID &&
      config.AWS_SECRET_ACCESS_KEY &&
      config.AWS_REGION &&
      config.SMS_ENTITY_ID &&
      config.SMS_SENDER_ID &&
      config.SMS_OTP_TEMPLATE_ID,
  );
  /** In production the fixed code works only when it is set explicitly, and only for the listed phones. */
  const acceptsDemoCode = (phone: string) => !config.isProd || (Boolean(config.OTP_DEMO_CODE) && demoPhones.has(phone));

  r.post('/auth/otp/request', {
    schema: { tags: ['auth'], body: OtpRequestZ, response: { 200: OtpRequestResZ } },
    config: { rateLimit: { max: 5, timeWindow: '1 minute', keyGenerator: req => `otp:${(req.body as { phone?: string } | undefined)?.phone ?? req.ip}` } },
  }, async req => {
    const id = randomUUID();
    const phone = req.body.phone;
    const isTestEnv = config.NODE_ENV === 'test';
    const isDemoPhone = demoPhones.has(phone) && acceptsDemoCode(phone);
    if (config.isProd && !isSmsConfigured && !isDemoPhone) {
      throw new AppError(503, 'SMS_NOT_CONFIGURED', 'SMS sign-in is not set up on this server.');
    }

    // Always mint a real cryptographically random 6-digit OTP in production/dev (deterministic in automated test suite).
    const generatedCode = isTestEnv ? demoOtpCode : String(randomInt(100000, 1000000));

    await prisma.otpRequest.create({
      data: {
        id,
        phone,
        codeHash: hashCode(id, generatedCode),
        expiresAt: new Date(Date.now() + OTP_TTL_SEC * 1000),
      },
    });

    if (!isTestEnv && isSmsConfigured && !isDemoPhone) {
      const smsRes = await sendOtpSms(config, phone, generatedCode);
      if (!smsRes.sent && config.isProd) {
        req.log.error({ phone, err: smsRes.error }, 'Failed to dispatch DLT OTP SMS');
        throw new AppError(502, 'SMS_SEND_FAILED', 'Could not send verification SMS. Please try again in a moment.');
      }
    }

    // The code goes back in the response only outside production: there it would let anyone sign in as anyone.
    return {
      requestId: id,
      expiresInSec: OTP_TTL_SEC,
      ...(config.isProd ? {} : { devCode: generatedCode }),
    };
  });

  r.post('/auth/otp/verify', {
    schema: { tags: ['auth'], body: OtpVerifyZ, response: { 200: AuthResZ } },
    config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
  }, async req => {
    const otp = await prisma.otpRequest.findUnique({ where: { id: req.body.requestId } });
    if (!otp || otp.consumedAt) throw badRequest('OTP_INVALID', 'That code is not valid. Request a new one.');
    if (otp.expiresAt < new Date()) throw badRequest('OTP_EXPIRED', 'That code has expired. Request a new one.');
    if (otp.attempts >= OTP_MAX_ATTEMPTS) throw new AppError(429, 'OTP_LOCKED', 'Too many wrong codes. Request a new one.');
    const expected = Buffer.from(otp.codeHash, 'hex');
    const given = Buffer.from(hashCode(otp.id, req.body.code), 'hex');
    const matchesGenerated = expected.length === given.length && timingSafeEqual(expected, given);

    const allowDemoOtp = acceptsDemoCode(otp.phone);
    const demoExpected = Buffer.from(hashCode(otp.id, demoOtpCode), 'hex');
    const matchesDemo = allowDemoOtp && demoExpected.length === given.length && timingSafeEqual(demoExpected, given);

    if (!matchesGenerated && !matchesDemo) {
      const attempts = otp.attempts + 1;
      await prisma.otpRequest.update({ where: { id: otp.id }, data: { attempts } });
      throw badRequest('OTP_INVALID', `Wrong code. ${Math.max(0, OTP_MAX_ATTEMPTS - attempts)} attempts left.`);
    }
    await prisma.otpRequest.update({ where: { id: otp.id }, data: { consumedAt: new Date() } });

    // The app keeps the token minted by POST /auth/google while the user confirms their mobile number, so a
    // "Continue with Google" → OTP flow links one account instead of creating a second, phone-only one.
    const authedGoogleUserId = pendingLinkUserId(req);

    let user = await prisma.user.findUnique({ where: { phone: otp.phone } });
    let isNew = !user;

    if (authedGoogleUserId) {
      const googleUser = await prisma.user.findUnique({
        where: { id: authedGoogleUserId },
        include: { _count: { select: { calls: true, contacts: true } } },
      });
      if (googleUser && !googleUser.phone) {
        if (!user) {
          user = await prisma.user.update({
            where: { id: googleUser.id },
            data: { phone: otp.phone, lastActiveAt: new Date() },
          });
          isNew = !user.onboarded;
        } else if (user.id !== googleUser.id) {
          // The phone already has an account: fold the Google identity into it and drop the stub Google account.
          const stubIsEmpty = googleUser._count.calls === 0 && googleUser._count.contacts === 0;
          if (stubIsEmpty) {
            const emailToLink = !user.email ? googleUser.email : null;
            const googleIdToLink = !user.googleId ? googleUser.googleId : null;
            const [, merged] = await prisma.$transaction([
              prisma.user.delete({ where: { id: googleUser.id } }),
              prisma.user.update({
                where: { id: user.id },
                data: {
                  ...(emailToLink ? { email: emailToLink } : {}),
                  ...(googleIdToLink ? { googleId: googleIdToLink, authProvider: 'google' } : {}),
                },
              }),
            ]);
            user = merged;
            await audit(prisma, userActor(user), 'auth.google.merged', {
              targetType: 'user',
              targetId: user.id,
              meta: { mergedUserId: googleUser.id, email: googleUser.email },
            });
          } else {
            // Never destroy call history or contacts automatically; an admin can merge these two by hand.
            req.log.warn(
              { keptUserId: user.id, duplicateUserId: googleUser.id },
              'Google account has data of its own; signed in as the phone account without merging',
            );
          }
          isNew = false;
        }
      }
    }

    if (!user) {
      user = await prisma.user.create({
        data: {
          phone: otp.phone, displayName: DEFAULT_DISPLAY_NAME, region: 'IN', contactSalt: randomBytes(16).toString('hex'),
          settings: { create: DEFAULT_SETTINGS },
        },
      });
    }
    if (user.suspended) throw new AppError(403, 'SUSPENDED', 'This account is suspended. Contact support.');
    await prisma.user.update({ where: { id: user.id }, data: { lastActiveAt: new Date() } });
    return { token: app.signUserToken(user.id), isNew, me: await loadMe(prisma, user.id) };
  });

  r.post('/auth/google', {
    schema: { tags: ['auth'], body: GoogleAuthZ, response: { 200: AuthResZ } },
    config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
  }, async req => {
    const allowedClientIds = (config.GOOGLE_CLIENT_IDS ?? '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
    const profile = await app.ctx.verifyGoogle({
      idToken: req.body.idToken,
      accessToken: req.body.accessToken,
      allowedClientIds,
    });

    let user = await prisma.user.findFirst({
      where: { OR: [{ googleId: profile.sub }, { email: profile.email }] },
    });
    if (!user) {
      // Already signed in on this device (phone account) and adding Google: link it instead of forking a
      // second account. The email/googleId lookup above already proved neither is attached elsewhere.
      const signedInId = pendingLinkUserId(req);
      if (signedInId) {
        const signedIn = await prisma.user.findUnique({ where: { id: signedInId } });
        if (signedIn && !signedIn.googleId && !signedIn.email) user = signedIn;
      }
    }
    const isNew = !user;
    if (!user) {
      user = await prisma.user.create({
        data: {
          phone: null,
          email: profile.email,
          googleId: profile.sub,
          authProvider: 'google',
          displayName: profile.name || DEFAULT_DISPLAY_NAME,
          region: 'IN',
          contactSalt: randomBytes(16).toString('hex'),
          settings: { create: DEFAULT_SETTINGS },
        },
      });
      await audit(prisma, userActor(user), 'auth.google.created', {
        targetType: 'user',
        targetId: user.id,
        meta: { email: profile.email },
      });
    } else {
      if (user.suspended) throw new AppError(403, 'SUSPENDED', 'This account is suspended. Contact support.');
      await prisma.user.update({
        where: { id: user.id },
        data: {
          googleId: user.googleId ?? profile.sub,
          email: user.email ?? profile.email,
          lastActiveAt: new Date(),
        },
      });
    }

    return { token: app.signUserToken(user.id), isNew, me: await loadMe(prisma, user.id) };
  });
}
