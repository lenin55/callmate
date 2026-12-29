import type { PrismaClient } from '@prisma/client';
import type { FastifyBaseLogger } from 'fastify';
import type { UserEvent } from '@callmate/shared';
import type { Config } from './config';
import { KeyedHub } from './lib/hub';
import type { LiveRegistry } from './modules/live/registry';
import type { GoogleTokenVerifier } from './modules/auth/google';
import type { CallAgentProvider, TelephonyProvider } from './providers/types';

/** Everything route handlers need, decorated onto the Fastify instance as `app.ctx`. */
export interface AppContext {
  config: Config;
  prisma: PrismaClient;
  agent: CallAgentProvider;
  /** Always the guarded wrapper: dial() re-checks the task is confirmed. */
  telephony: TelephonyProvider;
  live: LiveRegistry;
  /** `/v1/events` channel, keyed by user id. */
  userEvents: KeyedHub<UserEvent>;
  verifyGoogle: GoogleTokenVerifier;
  log: FastifyBaseLogger;
}

declare module 'fastify' {
  interface FastifyInstance {
    ctx: AppContext;
  }
}
