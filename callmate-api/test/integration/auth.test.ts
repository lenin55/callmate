import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { AuthResZ, MeZ, OtpRequestResZ } from '@callmate/shared';
import { bearer, ensureConfig, freshPhone, login, prisma, startApp, type TestApp } from '../helpers';

let t: TestApp;
beforeAll(async () => { await ensureConfig(); t = await startApp(); });
afterAll(() => t.close());

describe('mock OTP sign-in', () => {
  it('creates the user on first verify and signs them in again later', async () => {
    const phone = freshPhone();
    const req = await request(t.app.server).post('/v1/auth/otp/request').send({ phone }).expect(200);
    expect(OtpRequestResZ.parse(req.body)).toMatchObject({ expiresInSec: 300, devCode: '123456' });
    const stored = await prisma.otpRequest.findUniqueOrThrow({ where: { id: req.body.requestId } });
    expect(stored.codeHash).not.toContain('123456');

    const first = await request(t.app.server).post('/v1/auth/otp/verify').send({ requestId: req.body.requestId, code: '123456' }).expect(200);
    expect(AuthResZ.parse(first.body).isNew).toBe(true);
    expect(first.body.me.user.phoneMasked).toMatch(/^\+91 ••••• ••\d{3}$/);
    expect(first.body.me.settings).toMatchObject({ disclosureLocked: true, recordingNoticeLocked: true, confirmBeforeCallLocked: true });

    await request(t.app.server).post('/v1/auth/otp/verify').send({ requestId: req.body.requestId, code: '123456' }).expect(400);
    const again = await login(t.app, phone);
    expect(again.body.isNew).toBe(false);
    const me = await request(t.app.server).get('/v1/me').set(bearer(again.token)).expect(200);
    expect(MeZ.parse(me.body).user.id).toBe(first.body.me.user.id);
  });

  it('counts wrong codes and locks after five', async () => {
    const req = await request(t.app.server).post('/v1/auth/otp/request').send({ phone: freshPhone() }).expect(200);
    for (let i = 0; i < 5; i++) {
      const res = await request(t.app.server).post('/v1/auth/otp/verify').send({ requestId: req.body.requestId, code: '000000' }).expect(400);
      expect(res.body.error.code).toBe('OTP_INVALID');
    }
    const locked = await request(t.app.server).post('/v1/auth/otp/verify').send({ requestId: req.body.requestId, code: '123456' }).expect(429);
    expect(locked.body.error.code).toBe('OTP_LOCKED');
  });

  it('expires codes after five minutes', async () => {
    const req = await request(t.app.server).post('/v1/auth/otp/request').send({ phone: freshPhone() }).expect(200);
    await prisma.otpRequest.update({ where: { id: req.body.requestId }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const res = await request(t.app.server).post('/v1/auth/otp/verify').send({ requestId: req.body.requestId, code: '123456' }).expect(400);
    expect(res.body.error.code).toBe('OTP_EXPIRED');
  });

  it('rate limits OTP requests per number', async () => {
    const phone = freshPhone();
    for (let i = 0; i < 5; i++) await request(t.app.server).post('/v1/auth/otp/request').send({ phone }).expect(200);
    const res = await request(t.app.server).post('/v1/auth/otp/request').send({ phone }).expect(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
  });

  it('rejects bad input and missing tokens with the error shape', async () => {
    const bad = await request(t.app.server).post('/v1/auth/otp/request').send({ phone: '98400' }).expect(400);
    expect(bad.body.error.code).toBe('VALIDATION');
    const anon = await request(t.app.server).get('/v1/me').expect(401);
    expect(anon.body).toEqual({ error: { code: 'UNAUTHORIZED', message: expect.any(String) } });
    await request(t.app.server).get('/v1/me').set(bearer('not-a-jwt')).expect(401);
  });

  it('serves the OpenAPI document and health', async () => {
    const doc = await request(t.app.server).get('/docs/json').expect(200);
    expect(Object.keys(doc.body.paths)).toEqual(expect.arrayContaining(['/v1/tasks/{id}/confirm', '/admin/v1/metrics']));
    const health = await request(t.app.server).get('/health').expect(200);
    expect(health.body).toEqual({ ok: true, db: 'up', agent: 'mock', telephony: 'spy' });
  });

  it('creates and signs in a Google user via /v1/auth/google', async () => {
    const gApp = await startApp({
      verifyGoogle: async () => ({
        sub: 'google-sub-12345',
        email: 'anita.google@example.com',
        name: 'Anita Rao',
      }),
    });
    try {
      const first = await request(gApp.app.server)
        .post('/v1/auth/google')
        .send({ idToken: 'valid-google-id-token-12345' })
        .expect(200);
      expect(AuthResZ.parse(first.body)).toMatchObject({
        isNew: true,
        me: {
          user: {
            displayName: 'Anita Rao',
            email: 'anita.google@example.com',
            authProvider: 'google',
            phone: null,
          },
        },
      });

      const second = await request(gApp.app.server)
        .post('/v1/auth/google')
        .send({ idToken: 'valid-google-id-token-12345' })
        .expect(200);
      expect(second.body.isNew).toBe(false);
      expect(second.body.me.user.id).toBe(first.body.me.user.id);
    } finally {
      await gApp.close();
    }
  });

  it('links the verified number onto the Google account instead of creating a second one', async () => {
    const phone = freshPhone();
    const gApp = await startApp({
      verifyGoogle: async () => ({ sub: `google-link-${phone}`, email: `link.${phone}@example.com`, name: 'Link Tester' }),
    });
    try {
      const google = await request(gApp.app.server).post('/v1/auth/google').send({ idToken: 'google-id-token-for-tests' }).expect(200);
      const googleUserId = google.body.me.user.id as string;

      // The app keeps the Google token while the user confirms their mobile number.
      const otp = await request(gApp.app.server).post('/v1/auth/otp/request').set(bearer(google.body.token)).send({ phone }).expect(200);
      const verified = await request(gApp.app.server).post('/v1/auth/otp/verify')
        .set(bearer(google.body.token))
        .send({ requestId: otp.body.requestId, code: otp.body.devCode })
        .expect(200);

      expect(verified.body.me.user.id).toBe(googleUserId);
      expect(verified.body.me.user.phone).toBe(phone);
      expect(await prisma.user.count({ where: { OR: [{ phone }, { id: googleUserId }] } })).toBe(1);
    } finally {
      await gApp.close();
    }
  });

  it('folds a fresh Google sign-in into the account that already owns the number', async () => {
    const existing = await login(t.app);
    const gApp = await startApp({
      verifyGoogle: async () => ({ sub: `google-merge-${existing.phone}`, email: `merge.${existing.phone}@example.com` }),
    });
    try {
      const google = await request(gApp.app.server).post('/v1/auth/google').send({ idToken: 'google-id-token-for-tests' }).expect(200);
      const stubId = google.body.me.user.id as string;
      expect(stubId).not.toBe(existing.userId);

      const otp = await request(gApp.app.server).post('/v1/auth/otp/request').set(bearer(google.body.token)).send({ phone: existing.phone }).expect(200);
      const verified = await request(gApp.app.server).post('/v1/auth/otp/verify')
        .set(bearer(google.body.token))
        .send({ requestId: otp.body.requestId, code: otp.body.devCode })
        .expect(200);

      expect(verified.body.me.user.id).toBe(existing.userId);
      expect(verified.body.me.user.email).toBe(`merge.${existing.phone}@example.com`);
      expect(await prisma.user.findUnique({ where: { id: stubId } })).toBeNull();
    } finally {
      await gApp.close();
    }
  });

  it('links Google onto the signed-in phone account rather than forking one', async () => {
    const existing = await login(t.app);
    const gApp = await startApp({
      verifyGoogle: async () => ({ sub: `google-attach-${existing.phone}`, email: `attach.${existing.phone}@example.com` }),
    });
    try {
      const res = await request(gApp.app.server).post('/v1/auth/google').set(bearer(existing.token)).send({ idToken: 'google-id-token-for-tests' }).expect(200);
      expect(res.body.me.user.id).toBe(existing.userId);
      expect(res.body.me.user.phone).toBe(existing.phone);
      expect(await prisma.user.count({ where: { email: `attach.${existing.phone}@example.com` } })).toBe(1);
    } finally {
      await gApp.close();
    }
  });

  it('supports dev-google tokens in local dev when GOOGLE_CLIENT_IDS is unset', async () => {
    const devToken = `dev-google:${JSON.stringify({ email: 'dev.tester@example.com', name: 'Dev Tester' })}`;
    const res = await request(t.app.server)
      .post('/v1/auth/google')
      .send({ idToken: devToken })
      .expect(200);
    expect(AuthResZ.parse(res.body)).toMatchObject({
      me: {
        user: {
          displayName: 'Dev Tester',
          email: 'dev.tester@example.com',
          authProvider: 'google',
        },
      },
    });
  });
});
