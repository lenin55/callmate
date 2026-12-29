import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import websocket from '@fastify/websocket';
import { PrismaClient } from '@prisma/client';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { loadConfig, type Config } from './config';
import type { AppContext } from './context';
import { KeyedHub } from './lib/hub';
import { runRetentionSweep } from './lib/retention';
import { adminRoutes } from './modules/admin/routes';
import { verifyGoogleToken, type GoogleTokenVerifier } from './modules/auth/google';
import { authRoutes } from './modules/auth/routes';
import { businessRoutes } from './modules/business/routes';
import { callRoutes } from './modules/calls/routes';
import { callbackRoutes } from './modules/callbacks/routes';
import { contactRoutes } from './modules/contacts/routes';
import { eventRoutes } from './modules/events/routes';
import { homeRoutes } from './modules/home/routes';
import { LiveRegistry } from './modules/live/registry';
import { meRoutes } from './modules/me/routes';
import { playbookRoutes } from './modules/playbooks/routes';
import { registerBolnaInbound } from './modules/screening/bolna-inbound';
import { screeningRoutes } from './modules/screening/routes';
import { spamRoutes } from './modules/spam/routes';
import { taskRoutes } from './modules/tasks/routes';
import { voiceRoutes } from './modules/voice/routes';
import { setupAuth } from './plugins/auth';
import { setupDocs } from './plugins/docs';
import { setupErrors } from './plugins/errors';
import { GuardedTelephony } from './providers/guarded-telephony';
import { SarvamGeminiCallAgent } from './providers/live/agent';
import { BolnaTelephonyProvider } from './providers/live/bolna-telephony';
import { registerTwilioWebhooks, TwilioTelephonyProvider } from './providers/live/twilio-telephony';
import { MockCallAgent } from './providers/mock/agent';
import { MockTelephony } from './providers/mock/telephony';
import type { CallAgentProvider, TelephonyProvider } from './providers/types';

export interface BuildOptions {
  config?: Partial<Config>;
  prisma?: PrismaClient;
  /** Swap the voice AI (defaults to the scripted mock). */
  agent?: CallAgentProvider;
  /** Swap the phone network (defaults to the mock). It is always wrapped in GuardedTelephony. */
  telephony?: TelephonyProvider;
  logger?: boolean;
  /** Boot-time recovery + hourly retention sweep. On for the server, off for tests. */
  startJobs?: boolean;
  /** Override Google token verifier in tests. */
  verifyGoogle?: GoogleTokenVerifier;
}

const HOUR_MS = 3_600_000;

export async function buildApp(opts: BuildOptions = {}): Promise<FastifyInstance> {
  const config = loadConfig(process.env, opts.config);
  const app = Fastify({
    // Behind a reverse proxy on the same machine, rate limits need the visitor's address, not the proxy's.
    trustProxy: 'loopback',
    bodyLimit: 12 * 1024 * 1024,
    logger: opts.logger === false ? false : { level: config.NODE_ENV === 'test' ? 'warn' : 'info', redact: ['req.headers.authorization'] },
  });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  const prisma = opts.prisma ?? new PrismaClient({ datasourceUrl: config.DATABASE_URL });
  const isTest = config.NODE_ENV === 'test';
  const defaultAgent: CallAgentProvider =
    !isTest && (config.SARVAM_API_KEY || config.GEMINI_API_KEY)
      ? new SarvamGeminiCallAgent({ sarvamApiKey: config.SARVAM_API_KEY, geminiApiKey: config.GEMINI_API_KEY })
      : new MockCallAgent();

  // Bolna supplies the phone line and the voice agent together, so it wins over Twilio when configured.
  const bolnaProvider =
    !isTest && config.BOLNA_API_KEY && config.BOLNA_AGENT_ID
      ? new BolnaTelephonyProvider({
          apiKey: config.BOLNA_API_KEY,
          agentId: config.BOLNA_AGENT_ID,
          femaleAgentId: config.BOLNA_AGENT_ID_FEMALE,
          fromNumber: config.BOLNA_FROM_NUMBER,
          log: app.log,
          contextFor: taskId => ctx.live.outbound.get(taskId)?.bolnaCall(),
          onLines: (taskId, lines) => ctx.live.outbound.get(taskId)?.hearLines(lines),
          onPartial: (taskId, line) => ctx.live.outbound.get(taskId)?.hearPartialLine(line),
          onHungUp: taskId => ctx.live.outbound.get(taskId)?.noteHungUp(),
          onFinished: (taskId, execution, lines) => ctx.live.outbound.get(taskId)?.absorbBolnaExecution(execution, lines),
        })
      : null;

  const twilioProvider =
    !isTest && config.TWILIO_ACCOUNT_SID && config.TWILIO_AUTH_TOKEN && config.TWILIO_PHONE_NUMBER
      ? new TwilioTelephonyProvider({
          accountSid: config.TWILIO_ACCOUNT_SID,
          authToken: config.TWILIO_AUTH_TOKEN,
          fromNumber: config.TWILIO_PHONE_NUMBER,
          publicApiUrl: config.PUBLIC_API_URL || `http://localhost:${config.PORT}`,
          sarvamApiKey: config.SARVAM_API_KEY,
          speed: config.MOCK_SPEED,
          log: app.log,
        })
      : null;

  const ctx: AppContext = {
    config, prisma,
    agent: opts.agent ?? defaultAgent,
    telephony: new GuardedTelephony(opts.telephony ?? bolnaProvider ?? twilioProvider ?? new MockTelephony(config.MOCK_SPEED), prisma),
    live: new LiveRegistry(),
    userEvents: new KeyedHub(),
    verifyGoogle: opts.verifyGoogle ?? verifyGoogleToken,
    log: app.log,
  };
  app.decorate('ctx', ctx);

  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_req, body, done) => {
    try {
      done(null, Object.fromEntries(new URLSearchParams(String(body))));
    } catch (err) {
      done(err as Error, undefined);
    }
  });

  setupErrors(app);
  await app.register(cors, {
    origin: config.isProd
      ? config.corsOrigins
      : (origin, cb) => {
          if (!origin || config.corsOrigins.includes(origin) || /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/.test(origin)) {
            cb(null, true);
          } else {
            cb(null, false);
          }
        },
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
    exposedHeaders: ['content-disposition'],
  });
  await app.register(rateLimit, { global: false, hook: 'preHandler' });
  await setupDocs(app);
  await app.register(websocket);
  await setupAuth(app);

  app.get('/health', { schema: { hide: true } }, async (_req, reply) => {
    const db = await prisma.$queryRaw`SELECT 1`.then(() => 'up' as const, () => 'down' as const);
    return reply.code(db === 'up' ? 200 : 503).send({ ok: db === 'up', db, agent: ctx.agent.name, telephony: ctx.telephony.name });
  });

  await app.register(async v1 => {
    await v1.register(authRoutes);
    await v1.register(async authed => {
      authed.addHook('preHandler', app.requireUser);
      for (const routes of [
        meRoutes, homeRoutes, contactRoutes, callRoutes, callbackRoutes, businessRoutes,
        playbookRoutes, taskRoutes, screeningRoutes, spamRoutes, eventRoutes, voiceRoutes,
      ]) await authed.register(routes);
    });
  }, { prefix: '/v1' });
  await app.register(adminRoutes, { prefix: '/admin/v1' });
  registerBolnaInbound(app);
  if (twilioProvider) {
    await registerTwilioWebhooks(app, twilioProvider);
  }

  let sweeper: NodeJS.Timeout | undefined;
  if (opts.startJobs) {
    app.addHook('onReady', async () => {
      // Live calls are in memory; anything mid-call when the process died can't be resumed.
      await prisma.callTask.updateMany({ where: { status: { in: ['CONFIRMED', 'DIALLING', 'RINGING', 'IN_PROGRESS'] } }, data: { status: 'FAILED' } });
      await prisma.screeningSession.updateMany({ where: { status: { not: 'ENDED' } }, data: { status: 'ENDED', endedAt: new Date() } });
      const swept = await runRetentionSweep(prisma);
      app.log.info({ swept }, 'retention sweep');
      sweeper = setInterval(() => {
        runRetentionSweep(prisma).then(s => app.log.info({ swept: s }, 'retention sweep'), err => app.log.error({ err }, 'retention sweep failed'));
      }, HOUR_MS);
      sweeper.unref();
    });
  }

  app.addHook('onClose', async () => {
    if (sweeper) clearInterval(sweeper);
    bolnaProvider?.shutdown();
    ctx.live.shutdown();
    if (!opts.prisma) await prisma.$disconnect();
  });
  return app;
}
