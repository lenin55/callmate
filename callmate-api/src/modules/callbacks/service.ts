import type { Callback, Settings, User } from '@prisma/client';
import { LIMITS, maskPhone, type Callback as CallbackDto, type LangId, type RenderedOpening, type RetryPolicy, type Task } from '@callmate/shared';
import type { AppContext } from '../../context';
import { audit, userActor } from '../../lib/audit';
import { isBlockedDialNumber } from '../../lib/dial-safety';
import { callbackDto, taskDto } from '../../lib/dto';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors';
import { openingFor, personaOf } from '../../lib/opening';
import { planHash } from '../../lib/plan-hash';
import { loadActiveBusinessBrief, resolveOrCreateContact } from '../../lib/solopreneur';
import { loadSettings } from '../me/service';
import { assertTaskDialAllowed, launchOutboundSession, partyOf } from '../tasks/service';

async function assertCallbackDialable(ctx: AppContext, number: string) {
  if (isBlockedDialNumber(number)) throw badRequest('BLOCKED_NUMBER', 'Callmate never calls emergency or short-code numbers');
  if (await ctx.prisma.optOut.findUnique({ where: { number } })) {
    throw forbidden('RECIPIENT_OPTED_OUT', 'This person asked not to be called by Callmate again');
  }
}

async function resolveLanguage(ctx: AppContext, settings: Settings, contactId: string | null | undefined, lang: LangId | 'auto'): Promise<LangId> {
  if (lang !== 'auto') return lang;
  if (contactId) {
    const c = await ctx.prisma.savedContact.findUnique({ where: { id: contactId } });
    if (c) return c.language as LangId;
  }
  return settings.defaultLanguage as LangId;
}

async function assertOutboundLang(ctx: AppContext, language: LangId) {
  const cfg = await ctx.prisma.languageConfig.findUnique({ where: { id: language } });
  if (cfg && (!cfg.enabled || !cfg.outboundEnabled)) {
    throw badRequest('LANGUAGE_UNAVAILABLE', 'Callmate can’t make calls in that language yet');
  }
}

export async function buildCallbackPlan(
  ctx: AppContext,
  user: User,
  settings: Settings,
  opts: { contactId?: string | null; targetName: string; targetPhone: string; reason: string; language: LangId | 'auto' },
): Promise<{ language: LangId; plan: string[]; opening: RenderedOpening; planHash: string }> {
  const language = await resolveLanguage(ctx, settings, opts.contactId, opts.language);
  await assertOutboundLang(ctx, language);
  const contact = opts.contactId ? await ctx.prisma.savedContact.findFirst({ where: { id: opts.contactId, userId: user.id } }) : null;
  const businessBrief = await loadActiveBusinessBrief(ctx.prisma, user.id);
  const input = {
    goal: opts.reason,
    language,
    persona: personaOf(user, settings),
    contact: contact ? partyOf(contact) : { name: opts.targetName, phone: opts.targetPhone, language },
    businessBrief,
  };
  const plan = ctx.agent.planAsync ? await ctx.agent.planAsync(input) : ctx.agent.plan(input);
  const opening = await openingFor(ctx.prisma, user, settings, language);
  const hash = planHash({ number: opts.targetPhone, language, plan, openingText: opening.text });
  return { language, plan, opening, planHash: hash };
}

export async function ownCallback(ctx: AppContext, userId: string, id: string): Promise<Callback> {
  const row = await ctx.prisma.callback.findFirst({ where: { id, userId } });
  if (!row) throw notFound('Callback');
  return row;
}

export async function createCallback(
  ctx: AppContext,
  user: User,
  body: {
    contactId?: string;
    sourceCallId?: string;
    targetName: string;
    targetPhone: string;
    reason: string;
    scheduledFor: string;
    mode: 'REMIND' | 'AUTO_PRECONFIRMED';
    language: LangId | 'auto';
    planHash?: string;
    holdMs?: number;
    retryPolicy?: Partial<RetryPolicy>;
  },
): Promise<CallbackDto> {
  await assertCallbackDialable(ctx, body.targetPhone);
  const settings = await loadSettings(ctx.prisma, user);
  const contact = body.contactId
    ? await ctx.prisma.savedContact.findFirst({ where: { id: body.contactId, userId: user.id } })
    : await ctx.prisma.savedContact.findFirst({ where: { userId: user.id, phone: body.targetPhone } });
  if (body.contactId && !contact) throw notFound('Contact');

  const planned = await buildCallbackPlan(ctx, user, settings, {
    contactId: contact?.id,
    targetName: body.targetName,
    targetPhone: body.targetPhone,
    reason: body.reason,
    language: body.language,
  });

  if (!planned.plan.length) throw badRequest('PLAN_EMPTY', 'Describe what the callback is for first');

  let confirmedAt: Date | null = null;
  let holdMs: number | null = null;
  if (body.mode === 'AUTO_PRECONFIRMED') {
    if (!body.planHash || body.planHash !== planned.planHash) {
      throw conflict('PLAN_CHANGED', 'Review the callback plan and opening before pre-confirming.');
    }
    if (typeof body.holdMs !== 'number' || body.holdMs < LIMITS.minHoldMs) {
      throw badRequest('HOLD_TOO_SHORT', 'Press and hold for a second to pre-confirm auto-dial');
    }
    confirmedAt = new Date();
    holdMs = body.holdMs;
  }

  const created = await ctx.prisma.callback.create({
    data: {
      userId: user.id,
      contactId: contact?.id ?? null,
      sourceCallId: body.sourceCallId ?? null,
      targetName: body.targetName,
      targetPhone: body.targetPhone,
      reason: body.reason,
      scheduledFor: new Date(body.scheduledFor),
      mode: body.mode,
      status: 'SCHEDULED',
      language: planned.language,
      plan: planned.plan,
      opening: { ...planned.opening },
      planHash: planned.planHash,
      holdMs,
      confirmedAt,
      retryPolicy: {
        maxRetries: body.retryPolicy?.maxRetries ?? 2,
        intervalMinutes: body.retryPolicy?.intervalMinutes ?? 15,
        attempts: 0,
      },
    },
  });

  if (body.mode === 'AUTO_PRECONFIRMED') {
    await audit(ctx.prisma, userActor(user), 'callback.preconfirmed', {
      targetType: 'callback',
      targetId: created.id,
      meta: { holdMs, recipient: maskPhone(created.targetPhone), scheduledFor: created.scheduledFor.toISOString() },
    });
  }
  ctx.userEvents.publish(user.id, { type: 'callbacks.changed' });
  return callbackDto(created);
}

export async function confirmCallback(
  ctx: AppContext,
  user: User,
  id: string,
  body: {
    mode: 'REMIND' | 'AUTO_PRECONFIRMED';
    scheduledFor?: string;
    reason?: string;
    planHash?: string;
    holdMs?: number;
    retryPolicy?: Partial<RetryPolicy>;
  },
): Promise<CallbackDto> {
  const existing = await ownCallback(ctx, user.id, id);
  if (!['SUGGESTED', 'SCHEDULED', 'MISSED'].includes(existing.status)) {
    throw conflict('INVALID_STATE', `This callback is already ${existing.status.toLowerCase()}`);
  }
  await assertCallbackDialable(ctx, existing.targetPhone);
  const settings = await loadSettings(ctx.prisma, user);
  const reason = body.reason ?? existing.reason;
  const planned = await buildCallbackPlan(ctx, user, settings, {
    contactId: existing.contactId,
    targetName: existing.targetName,
    targetPhone: existing.targetPhone,
    reason,
    language: existing.language as LangId,
  });

  let confirmedAt: Date | null = null;
  let holdMs: number | null = null;
  if (body.mode === 'AUTO_PRECONFIRMED') {
    if (!body.planHash || body.planHash !== planned.planHash) {
      throw conflict('PLAN_CHANGED', 'The callback plan changed. Review it again before pre-confirming.');
    }
    if (typeof body.holdMs !== 'number' || body.holdMs < LIMITS.minHoldMs) {
      throw badRequest('HOLD_TOO_SHORT', 'Press and hold for a second to pre-confirm auto-dial');
    }
    confirmedAt = new Date();
    holdMs = body.holdMs;
  }

  const prevRp = (existing.retryPolicy ?? {}) as Partial<RetryPolicy>;
  const updated = await ctx.prisma.callback.update({
    where: { id: existing.id },
    data: {
      status: 'SCHEDULED',
      mode: body.mode,
      reason,
      scheduledFor: body.scheduledFor ? new Date(body.scheduledFor) : existing.scheduledFor,
      plan: planned.plan,
      opening: { ...planned.opening },
      planHash: planned.planHash,
      confirmedAt,
      holdMs,
      retryPolicy: {
        maxRetries: body.retryPolicy?.maxRetries ?? prevRp.maxRetries ?? 2,
        intervalMinutes: body.retryPolicy?.intervalMinutes ?? prevRp.intervalMinutes ?? 15,
        attempts: prevRp.attempts ?? 0,
      },
    },
  });

  if (body.mode === 'AUTO_PRECONFIRMED') {
    await audit(ctx.prisma, userActor(user), 'callback.preconfirmed', {
      targetType: 'callback',
      targetId: updated.id,
      meta: { holdMs, recipient: maskPhone(updated.targetPhone), scheduledFor: updated.scheduledFor.toISOString() },
    });
  }
  ctx.userEvents.publish(user.id, { type: 'callbacks.changed' });
  return callbackDto(updated);
}

export async function rescheduleCallback(
  ctx: AppContext,
  user: User,
  id: string,
  body: { scheduledFor: string; reason?: string },
): Promise<CallbackDto> {
  const existing = await ownCallback(ctx, user.id, id);
  if (['DIALLING', 'COMPLETED', 'CANCELLED'].includes(existing.status)) {
    throw conflict('INVALID_STATE', `Can't reschedule a ${existing.status.toLowerCase()} callback`);
  }
  const settings = await loadSettings(ctx.prisma, user);
  const reasonChanged = body.reason !== undefined && body.reason.trim() !== existing.reason;
  const reason = body.reason?.trim() ?? existing.reason;
  const planned = await buildCallbackPlan(ctx, user, settings, {
    contactId: existing.contactId,
    targetName: existing.targetName,
    targetPhone: existing.targetPhone,
    reason,
    language: existing.language as LangId,
  });

  const updated = await ctx.prisma.callback.update({
    where: { id: existing.id },
    data: {
      scheduledFor: new Date(body.scheduledFor),
      status: 'SCHEDULED',
      reason,
      plan: planned.plan,
      opening: { ...planned.opening },
      planHash: planned.planHash,
      // If the user changed what will be said, clear prior pre-confirmation (Non-Negotiable #2)
      ...(reasonChanged ? { mode: 'REMIND', confirmedAt: null, holdMs: null } : {}),
    },
  });
  ctx.userEvents.publish(user.id, { type: 'callbacks.changed' });
  return callbackDto(updated);
}

export async function cancelCallback(ctx: AppContext, user: User, id: string): Promise<CallbackDto> {
  const existing = await ownCallback(ctx, user.id, id);
  if (existing.status === 'COMPLETED' || existing.status === 'DIALLING') {
    throw conflict('INVALID_STATE', `This callback is already ${existing.status.toLowerCase()}`);
  }
  const updated = await ctx.prisma.callback.update({
    where: { id: existing.id },
    data: { status: 'CANCELLED' },
  });
  ctx.userEvents.publish(user.id, { type: 'callbacks.changed' });
  return callbackDto(updated);
}

/**
 * Trigger a callback call now.
 * Non-Negotiable #2:
 * - REMIND mode (or unconfirmed callbacks) MUST pass a matching planHash AND holdMs >= 1000.
 * - AUTO_PRECONFIRMED callbacks MUST already have confirmedAt + holdMs >= 1000 + valid current planHash
 *   (and template must not have changed since confirmation).
 */
export async function triggerCallbackNow(
  ctx: AppContext,
  user: User,
  id: string,
  body: { planHash?: string; holdMs?: number },
): Promise<{ callback: CallbackDto; task: Task }> {
  const cb = await ownCallback(ctx, user.id, id);
  if (!['SUGGESTED', 'SCHEDULED', 'MISSED'].includes(cb.status)) {
    throw conflict('INVALID_STATE', `This callback is already ${cb.status.toLowerCase()}`);
  }

  const settings = await loadSettings(ctx.prisma, user);
  const language = cb.language as LangId;
  await assertOutboundLang(ctx, language);
  const opening = await openingFor(ctx.prisma, user, settings, language);
  const plan = Array.isArray(cb.plan) && cb.plan.length ? (cb.plan as string[]) : [cb.reason];
  const freshHash = planHash({ number: cb.targetPhone, language, plan, openingText: opening.text });

  let holdMs: number;
  let confirmedAt: Date;

  if (cb.mode === 'AUTO_PRECONFIRMED' && cb.confirmedAt && cb.holdMs && cb.holdMs >= LIMITS.minHoldMs) {
    if (cb.planHash !== freshHash) {
      await ctx.prisma.callback.update({
        where: { id: cb.id },
        data: { opening: { ...opening }, planHash: freshHash, mode: 'REMIND', confirmedAt: null, holdMs: null },
      });
      throw conflict('PLAN_CHANGED', 'The opening line or plan changed since pre-confirmation. Confirm again.');
    }
    holdMs = cb.holdMs;
    confirmedAt = cb.confirmedAt;
  } else {
    if (!body.planHash) throw conflict('CONFIRMATION_REQUIRED', 'Hold to confirm this callback before dialling.');
    if (body.planHash !== freshHash || (cb.planHash && cb.planHash !== freshHash)) {
      await ctx.prisma.callback.update({
        where: { id: cb.id },
        data: { opening: { ...opening }, planHash: freshHash },
      });
      throw conflict('PLAN_CHANGED', 'The callback plan changed. Review it again before confirming.');
    }
    if (typeof body.holdMs !== 'number' || body.holdMs < LIMITS.minHoldMs) {
      throw badRequest('HOLD_TOO_SHORT', 'Press and hold for a second to place the call');
    }
    holdMs = body.holdMs;
    confirmedAt = new Date();
  }

  await assertTaskDialAllowed(ctx, user.id, cb.targetPhone);

  const contact = await resolveOrCreateContact(ctx.prisma, {
    userId: user.id,
    contactId: cb.contactId,
    name: cb.targetName,
    phone: cb.targetPhone,
    language,
  });

  const task = await ctx.prisma.callTask.create({
    data: {
      userId: user.id,
      contactId: contact.id,
      status: 'CONFIRMED',
      goal: cb.reason,
      language,
      plan,
      opening: { ...opening },
      planHash: freshHash,
      listenLive: settings.listenLive,
      handover: settings.handover,
      confirmedAt,
      holdMs,
    },
    include: { contact: true },
  });

  await ctx.prisma.callback.update({
    where: { id: cb.id },
    data: { status: 'DIALLING', contactId: contact.id, confirmedAt, holdMs },
  });

  await audit(ctx.prisma, userActor(user), 'callback.triggered', {
    targetType: 'callback',
    targetId: cb.id,
    meta: { taskId: task.id, mode: cb.mode, holdMs, recipient: maskPhone(cb.targetPhone) },
  });
  await audit(ctx.prisma, userActor(user), 'task.confirmed', {
    targetType: 'task',
    targetId: task.id,
    meta: { planHash: freshHash, holdMs, language, recipient: maskPhone(contact.phone), callbackId: cb.id },
  });

  await launchOutboundSession(ctx, { user, settings, task, opening, callbackId: cb.id });
  ctx.userEvents.publish(user.id, { type: 'callbacks.changed' });

  const [updatedCb, updatedTask] = await Promise.all([
    ctx.prisma.callback.findUniqueOrThrow({ where: { id: cb.id } }),
    ctx.prisma.callTask.findUniqueOrThrow({ where: { id: task.id }, include: { contact: true } }),
  ]);

  return { callback: callbackDto(updatedCb), task: taskDto(updatedTask) };
}
