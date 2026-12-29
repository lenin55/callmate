import type { CallTask, SavedContact, Settings, User } from '@prisma/client';
import { LIMITS, maskPhone, type LangId, type RenderedOpening, type Task } from '@callmate/shared';
import type { AppContext } from '../../context';
import { audit, userActor } from '../../lib/audit';
import { isBlockedDialNumber } from '../../lib/dial-safety';
import { taskDto } from '../../lib/dto';
import { AppError, badRequest, conflict, forbidden, notFound } from '../../lib/errors';
import { openingFor, personaOf } from '../../lib/opening';
import { planHash } from '../../lib/plan-hash';
import { loadActiveBusinessBrief, partyWithMemories } from '../../lib/solopreneur';
import { istDayStart } from '../../lib/time';
import type { PartyRef } from '../../providers/types';
import { loadSettings } from '../me/service';
import { OutboundSession } from './live-session';

type TaskWithContact = CallTask & { contact: SavedContact };

export const partyOf = (c: SavedContact): PartyRef => ({
  name: c.name,
  phone: c.phone,
  language: c.language as LangId,
  tag: c.tag,
  category: c.category,
  tone: c.tone,
  vipBypass: c.vipBypass,
});

export async function ownContact(ctx: AppContext, userId: string, contactId: string): Promise<SavedContact> {
  const c = await ctx.prisma.savedContact.findFirst({ where: { id: contactId, userId } });
  if (!c) throw notFound('Contact');
  return c;
}

export async function ownTask(ctx: AppContext, userId: string, id: string): Promise<TaskWithContact> {
  const t = await ctx.prisma.callTask.findFirst({ where: { id, userId }, include: { contact: true } });
  if (!t) throw notFound('Task');
  return t;
}

async function assertDialable(ctx: AppContext, number: string): Promise<void> {
  if (isBlockedDialNumber(number)) throw badRequest('BLOCKED_NUMBER', 'Callmate never calls emergency or short-code numbers');
  if (await ctx.prisma.optOut.findUnique({ where: { number } })) {
    throw forbidden('RECIPIENT_OPTED_OUT', 'This person asked not to be called by Callmate again');
  }
}

export async function assertTaskDialAllowed(ctx: AppContext, userId: string, number: string): Promise<void> {
  await assertDialable(ctx, number);
  const confirmedToday = await ctx.prisma.callTask.count({ where: { userId, confirmedAt: { gte: istDayStart() } } });
  if (confirmedToday >= LIMITS.outboundPerDay) throw new AppError(429, 'DAILY_LIMIT', `Callmate makes at most ${LIMITS.outboundPerDay} calls a day for you`);
}

async function assertOutboundLanguage(ctx: AppContext, language: LangId): Promise<void> {
  const cfg = await ctx.prisma.languageConfig.findUnique({ where: { id: language } });
  if (cfg && (!cfg.enabled || !cfg.outboundEnabled)) {
    throw badRequest('LANGUAGE_UNAVAILABLE', 'Callmate can’t make calls in that language yet');
  }
}

interface Planned { language: LangId; plan: string[]; opening: RenderedOpening; planHash: string }

/** Resolve the language, ask the agent for a plan, render the locked opening, fingerprint it all. */
export async function makePlan(ctx: AppContext, user: User, settings: Settings, contact: SavedContact, goal: string, lang: LangId | 'auto'): Promise<Planned> {
  const language = lang === 'auto' ? (contact.language as LangId) : lang;
  await assertOutboundLanguage(ctx, language);
  const [party, businessBrief, opening] = await Promise.all([
    partyWithMemories(ctx.prisma, contact),
    loadActiveBusinessBrief(ctx.prisma, user.id),
    openingFor(ctx.prisma, user, settings, language),
  ]);
  const input = { goal, contact: party, language, persona: personaOf(user, settings), businessBrief };
  const plan = ctx.agent.planAsync ? await ctx.agent.planAsync(input) : ctx.agent.plan(input);
  return { language, plan, opening, planHash: planHash({ number: contact.phone, language, plan, openingText: opening.text }) };
}

export async function createTask(ctx: AppContext, user: User, input: { contactId: string; goal: string; language: LangId | 'auto'; listenLive?: boolean; handover?: boolean }): Promise<Task> {
  const contact = await ownContact(ctx, user.id, input.contactId);
  await assertDialable(ctx, contact.phone);
  const settings = await loadSettings(ctx.prisma, user);
  const p = await makePlan(ctx, user, settings, contact, input.goal, input.language);
  const task = await ctx.prisma.callTask.create({
    data: {
      userId: user.id, contactId: contact.id, goal: input.goal, language: p.language, plan: p.plan, opening: { ...p.opening },
      planHash: p.planHash, status: p.plan.length ? 'PLANNED' : 'DRAFT',
      listenLive: input.listenLive ?? settings.listenLive, handover: input.handover ?? settings.handover,
    },
    include: { contact: true },
  });
  return taskDto(task);
}

const EDITABLE: CallTask['status'][] = ['DRAFT', 'PLANNED'];

export async function patchTask(ctx: AppContext, user: User, id: string, patch: { contactId?: string; goal?: string; language?: LangId | 'auto'; listenLive?: boolean; handover?: boolean }): Promise<Task> {
  const task = await ownTask(ctx, user.id, id);
  if (!EDITABLE.includes(task.status)) throw conflict('INVALID_STATE', 'This call can no longer be edited');
  const contact = patch.contactId ? await ownContact(ctx, user.id, patch.contactId) : task.contact;
  await assertDialable(ctx, contact.phone);
  const settings = await loadSettings(ctx.prisma, user);
  const goal = patch.goal ?? task.goal;
  const p = await makePlan(ctx, user, settings, contact, goal, patch.language ?? (task.language as LangId));
  const updated = await ctx.prisma.callTask.update({
    where: { id },
    data: {
      contactId: contact.id, goal, language: p.language, plan: p.plan, opening: { ...p.opening }, planHash: p.planHash,
      status: p.plan.length ? 'PLANNED' : 'DRAFT',
      ...(patch.listenLive !== undefined ? { listenLive: patch.listenLive } : {}),
      ...(patch.handover !== undefined ? { handover: patch.handover } : {}),
    },
    include: { contact: true },
  });
  return taskDto(updated);
}

/**
 * The explicit confirmation step and the ONLY path to dialling. The user must echo the plan hash they
 * were shown and have held the button for at least LIMITS.minHoldMs.
 */
export async function confirmTask(ctx: AppContext, user: User, id: string, body: { planHash: string; holdMs: number }): Promise<Task> {
  const { prisma } = ctx;
  const task = await ownTask(ctx, user.id, id);
  if (task.status === 'DRAFT') throw badRequest('PLAN_EMPTY', 'Describe what the call is for first');
  if (task.status !== 'PLANNED') throw conflict('INVALID_STATE', `This call is already ${task.status.toLowerCase()}`);
  if (body.planHash !== task.planHash) throw conflict('PLAN_CHANGED', 'The call plan changed. Review it again before confirming.');

  // The template may have been edited since the plan was shown: re-render and refuse if the opening moved.
  const settings = await loadSettings(prisma, user);
  const opening = await openingFor(prisma, user, settings, task.language as LangId);
  const fresh = planHash({ number: task.contact.phone, language: task.language, plan: task.plan as string[], openingText: opening.text });
  if (fresh !== task.planHash) {
    await prisma.callTask.update({ where: { id }, data: { opening: { ...opening }, planHash: fresh } });
    throw conflict('PLAN_CHANGED', 'The opening line was updated. Review the call again before confirming.');
  }
  if (body.holdMs < LIMITS.minHoldMs) throw badRequest('HOLD_TOO_SHORT', 'Press and hold for a second to place the call');
  await assertTaskDialAllowed(ctx, user.id, task.contact.phone);

  // Atomic: only a still-PLANNED task with the same hash can become CONFIRMED.
  const confirmedAt = new Date();
  const res = await prisma.callTask.updateMany({
    where: { id, status: 'PLANNED', planHash: body.planHash },
    data: { status: 'CONFIRMED', confirmedAt, holdMs: body.holdMs },
  });
  if (!res.count) throw conflict('PLAN_CHANGED', 'The call changed while confirming. Review it again.');
  await audit(prisma, userActor(user), 'task.confirmed', {
    targetType: 'task', targetId: id, meta: { planHash: task.planHash, holdMs: body.holdMs, language: task.language, recipient: maskPhone(task.contact.phone) },
  });

  const session = await launchOutboundSession(ctx, { user, settings, task, opening });
  return taskDto({ ...task, status: session.taskStatus, confirmedAt, holdMs: body.holdMs });
}

export async function launchOutboundSession(
  ctx: AppContext,
  opts: { user: User; settings: Settings; task: TaskWithContact; opening: RenderedOpening; callbackId?: string },
): Promise<OutboundSession> {
  const { prisma } = ctx;
  const [party, businessBrief] = await Promise.all([
    partyWithMemories(prisma, opts.task.contact),
    loadActiveBusinessBrief(prisma, opts.user.id),
  ]);
  const session = new OutboundSession(
    {
      prisma,
      agent: ctx.agent,
      telephony: ctx.telephony,
      speed: ctx.config.MOCK_SPEED,
      log: ctx.log,
      onCallsChanged: uid => ctx.userEvents.publish(uid, { type: 'calls.changed' }),
      onCallbacksChanged: uid => ctx.userEvents.publish(uid, { type: 'callbacks.changed' }),
      onContactsChanged: uid => ctx.userEvents.publish(uid, { type: 'contacts.changed' }),
    },
    {
      taskId: opts.task.id,
      userId: opts.user.id,
      contact: opts.task.contact,
      listening: opts.task.listenLive,
      callbackId: opts.callbackId,
      userPhone: opts.user.phone,
      task: {
        goal: opts.task.goal,
        plan: opts.task.plan as string[],
        language: opts.task.language as LangId,
        contact: party,
        opening: opts.opening,
        persona: personaOf(opts.user, opts.settings),
        businessBrief,
      },
    },
  );
  ctx.live.outbound.set(opts.task.id, session);
  try {
    await session.start();
    return session;
  } catch (err) {
    ctx.live.outbound.delete(opts.task.id);
    throw err;
  }
}

const CANCELLABLE: CallTask['status'][] = ['DRAFT', 'PLANNED', 'CONFIRMED', 'DIALLING', 'RINGING'];

export async function cancelTask(ctx: AppContext, user: User, id: string): Promise<Task> {
  const task = await ownTask(ctx, user.id, id);
  if (!CANCELLABLE.includes(task.status)) throw conflict('INVALID_STATE', 'This call can’t be cancelled now; end it instead');
  const session = ctx.live.outbound.get(id);
  if (session && !session.isEnded) await session.end();
  else await ctx.prisma.callTask.update({ where: { id }, data: { status: 'CANCELLED' } });
  return taskDto(await ctx.prisma.callTask.findUniqueOrThrow({ where: { id }, include: { contact: true } }));
}

export async function liveSession(ctx: AppContext, user: User, id: string): Promise<OutboundSession> {
  await ownTask(ctx, user.id, id);
  const s = ctx.live.outbound.get(id);
  if (!s || s.isEnded) throw conflict('NO_LIVE_CALL', 'This call is not in progress');
  return s;
}
