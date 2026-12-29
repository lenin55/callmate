/**
 * Incoming calls answered by Bolna. Before its agent speaks, Bolna asks us who is calling whom
 * (`GET /webhooks/bolna/inbound`), and we have 3 seconds to answer with the variables for the call. An
 * empty answer means "turn this caller away" (with Bolna's "only from the chosen database" setting on).
 *
 * Who the call is for comes from the database, not from configuration: a user is reached on the Callmate
 * number given to them (`User.screeningNumber`), or on an agent of their own (`User.screeningAgentId`).
 * So a number can be handed out while the API keeps running, and nothing has to be edited on the server.
 */
import { timingSafeEqual, createHash } from 'node:crypto';
import type { PrismaClient, User } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { PhoneZ } from '@callmate/shared';
import { callVariables, sendEvent } from '../../providers/live/bolna';
import { BOLNA_EVENT } from '../../providers/live/bolna-agent';
import { watchCall } from '../../providers/live/bolna-watch';
import { startRealScreening } from './service';

const QueryZ = z.looseObject({ contact_number: z.string(), agent_id: z.string(), execution_id: z.uuid() });

/**
 * Bolna names the number that was dialled differently depending on the telephony provider, and its
 * docs pin none of them down, so every spelling we have seen is accepted.
 */
const CALLED_KEYS = ['called_number', 'to_number', 'to_phone_number', 'to', 'phone_number', 'callee_number', 'recipient_phone_number'] as const;

/** A '+' in a query string arrives as a space unless it was encoded, and numbers come spaced or dashed. */
export const inboundPhone = (raw: unknown): string | null => {
  if (typeof raw !== 'string') return null;
  const digits = raw.replace(/[\s()-]/g, '');
  const parsed = PhoneZ.safeParse(digits.replace(/^(?=\d)/, '+'));
  return parsed.success ? parsed.data : null;
};

/** The Callmate number the caller dialled, whichever name Bolna gave it. */
export const calledNumber = (query: Record<string, unknown>): string | null => {
  for (const key of CALLED_KEYS) {
    const phone = inboundPhone(query[key]);
    if (phone) return phone;
  }
  return null;
};

/**
 * The user this call is for. The dialled number decides it; an agent of the user's own is the fallback,
 * and an agent shared by several users decides nothing, so such a call is turned away rather than
 * shown to the wrong person.
 */
export async function userForInboundCall(
  prisma: Pick<PrismaClient, 'user'>,
  query: Record<string, unknown> & { agent_id: string },
): Promise<User | null> {
  const dialled = calledNumber(query);
  if (dialled) {
    const user = await prisma.user.findUnique({ where: { screeningNumber: dialled } });
    if (user) return user;
  }
  const byAgent = await prisma.user.findMany({ where: { screeningAgentId: query.agent_id }, take: 2 });
  return byAgent.length === 1 ? byAgent[0] : null;
}

export function registerBolnaInbound(app: FastifyInstance): void {
  const { ctx } = app;
  const { BOLNA_API_KEY: apiKey, BOLNA_INBOUND_TOKEN: token } = ctx.config;
  if (!apiKey || !token) return;
  const digest = (s: string) => createHash('sha256').update(s).digest();
  const seen = new Set<string>();
  const watches = new Set<{ stop: () => void }>();
  app.addHook('onClose', async () => { for (const w of watches) w.stop(); });

  app.get('/webhooks/bolna/inbound', { schema: { hide: true }, config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req, reply) => {
    const rawAuth = (req.headers.authorization ?? '').trim();
    const given = /^Bearer\s+(.+)$/i.exec(rawAuth)?.[1] ?? rawAuth;
    if (!given || !timingSafeEqual(digest(given), digest(token))) return reply.code(401).send({});
    const query = QueryZ.safeParse(req.query);
    if (!query.success) return reply.code(400).send({});
    const { agent_id, execution_id } = query.data;
    const number = inboundPhone(query.data.contact_number);
    const user = await userForInboundCall(ctx.prisma, query.data);
    if (!user) {
      // Only the field names, never the numbers in them: this says which number Bolna sends us.
      ctx.log.warn({ agentId: agent_id, fields: Object.keys(query.data) }, 'incoming call for no known user');
      return {};
    }
    if (user.suspended || !number || seen.has(execution_id)) return {};
    seen.add(execution_id);
    if (seen.size > 500) seen.delete(seen.values().next().value!);

    const cfg = { apiKey, log: ctx.log };
    const started = await startRealScreening(ctx, user, {
      number,
      remote: {
        reply: async text => { await sendEvent(cfg, execution_id, BOLNA_EVENT.reply, { reply_text: text }); },
        decline: async () => { await sendEvent(cfg, execution_id, BOLNA_EVENT.decline); },
        block: async () => { await sendEvent(cfg, execution_id, BOLNA_EVENT.block); },
        pickUp: async () => { await sendEvent(cfg, execution_id, BOLNA_EVENT.takeOver); },
      },
    });
    if ('rejected' in started) {
      ctx.log.info({ userId: user.id, reason: started.rejected }, 'incoming call turned away');
      return {};
    }
    const { runtime, context, lang } = started;
    const fail = (what: string) => (err: unknown) => ctx.log.error({ err, executionId: execution_id }, what);
    const watch = watchCall(cfg, execution_id, {
      onConnected: () => void runtime.remoteAnswered().catch(fail('screening answer failed')),
      onLines: lines => void runtime.hearLines(lines).catch(fail('screening lines failed')),
      onPartial: line => runtime.hearPartialLine(line),
      onFinished: async (execution, lines) => {
        watches.delete(watch);
        await runtime.remoteFinished(lines, execution?.summary ?? null, execution?.telephony_data?.recording_url ?? null);
      },
    });
    watches.add(watch);
    return {
      ...callVariables({
        openingText: context.opening.text, goal: '', plan: [], contactName: '', userName: context.persona.userName,
        assistantName: context.persona.assistant, language: lang, userPhone: user.phone,
      }),
      agent_language: lang,
      reply_text: '',
    };
  });
}
