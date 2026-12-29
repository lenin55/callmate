import type { User } from '@prisma/client';
import { formatPhone, type LangId, type Screening } from '@callmate/shared';
import type { AppContext } from '../../context';
import { screeningDto } from '../../lib/dto';
import { conflict, notFound } from '../../lib/errors';
import { openingFor, personaOf } from '../../lib/opening';
import { buildAvailabilityContext, loadActiveBusinessBrief, partyWithMemories } from '../../lib/solopreneur';
import { COURIER, SPAM_CALLER } from '../../providers/mock/screening';
import type { ScreeningContext, ScreeningKind, ScreeningScript } from '../../providers/types';
import { loadSettings } from '../me/service';
import { ScreeningRuntime, type RemoteScreening, type ScreeningDeps } from './live-screening';

/** Who rings in a simulated incoming call (the dev/demo stand-in for a telephony webhook). */
const SIMULATED_CALLER: Record<ScreeningKind, { number: string }> = {
  unknown: { number: COURIER.number },
  spam: { number: SPAM_CALLER.number },
};

const screeningDeps = (ctx: AppContext): ScreeningDeps => ({
  prisma: ctx.prisma,
  agent: ctx.agent,
  speed: ctx.config.MOCK_SPEED,
  log: ctx.log,
  onCallsChanged: uid => ctx.userEvents.publish(uid, { type: 'calls.changed' }),
  onCallbacksChanged: uid => ctx.userEvents.publish(uid, { type: 'callbacks.changed' }),
  onContactsChanged: uid => ctx.userEvents.publish(uid, { type: 'contacts.changed' }),
});

/** An incoming call reaches the assistant: create the session, start screening, ping the user's phone. */
export async function startScreening(
  ctx: AppContext,
  user: User,
  kind: ScreeningKind,
  language?: LangId,
  contactId?: string,
): Promise<Screening> {
  const { prisma } = ctx;
  const settings = await loadSettings(prisma, user);
  const callerContactRow = contactId
    ? await prisma.savedContact.findFirst({ where: { id: contactId, userId: user.id } })
    : null;
  if (contactId && !callerContactRow) throw notFound('Contact');

  const callerNumber = callerContactRow?.phone ?? SIMULATED_CALLER[kind].number;
  const matchedContact = callerContactRow ?? (kind === 'unknown'
    ? await prisma.savedContact.findFirst({ where: { userId: user.id, phone: callerNumber } })
    : null);
  const lang: LangId = language ?? ((matchedContact?.language as LangId | undefined) ?? (settings.defaultLanguage as LangId));

  const [reg, businessBrief, callerParty] = await Promise.all([
    prisma.spamNumber.findUnique({ where: { number: callerNumber } }),
    kind === 'unknown' ? loadActiveBusinessBrief(prisma, user.id) : Promise.resolve(null),
    matchedContact ? partyWithMemories(prisma, matchedContact) : Promise.resolve(null),
  ]);
  const registry = reg && reg.status === 'ACTIVE' ? { category: reg.category, label: reg.label, reports: reg.reports } : null;
  const availability = buildAvailabilityContext(settings, matchedContact);
  const context: ScreeningContext = {
    persona: personaOf(user, settings),
    language: lang,
    opening: await openingFor(prisma, user, settings, lang),
    registry,
    businessBrief,
    availability,
    callerContact: callerContactRow ? callerParty : null,
  };
  const script = ctx.agent.screeningScript(kind, context);
  const row = await prisma.screeningSession.create({
    data: {
      userId: user.id, kind, status: 'RINGING', number: script.caller.number, numberDisplay: script.caller.numberDisplay,
      location: script.caller.location, label: script.caller.label, tags: script.tags, replies: [],
    },
  });
  const runtime = new ScreeningRuntime(
    screeningDeps(ctx),
    row, kind, context, script, matchedContact?.id ?? null,
  );
  ctx.live.screenings.set(row.id, runtime);
  const dto = { ...screeningDto(row), language: lang };
  ctx.userEvents.publish(user.id, { type: 'incoming', screening: dto });
  return dto;
}

export interface RealCaller { number: string; remote: RemoteScreening }
export type RealScreening = { runtime: ScreeningRuntime; context: ScreeningContext; lang: LangId } | { rejected: 'blocked' | 'spam' };

/** A real incoming call reached the assistant. Blocked numbers and known spam are turned away unanswered. */
export async function startRealScreening(ctx: AppContext, user: User, caller: RealCaller): Promise<RealScreening> {
  const { prisma } = ctx;
  const settings = await loadSettings(prisma, user);
  const [blocked, reg, contact] = await Promise.all([
    prisma.block.findUnique({ where: { userId_number: { userId: user.id, number: caller.number } } }),
    prisma.spamNumber.findUnique({ where: { number: caller.number } }),
    prisma.savedContact.findFirst({ where: { userId: user.id, phone: caller.number } }),
  ]);
  if (blocked) return { rejected: 'blocked' };
  const registry = reg && reg.status === 'ACTIVE' ? { category: reg.category, label: reg.label, reports: reg.reports } : null;
  if (registry && !contact && settings.ruleSpam === 'block') {
    await prisma.spamBlockEvent.create({ data: { userId: user.id, number: caller.number, category: registry.category } }).catch(() => {});
    return { rejected: 'spam' };
  }

  const lang = ((contact?.language ?? settings.defaultLanguage) as LangId);
  const context: ScreeningContext = {
    persona: personaOf(user, settings), language: lang, opening: await openingFor(prisma, user, settings, lang), registry,
    businessBrief: null, availability: buildAvailabilityContext(settings, contact), callerContact: null,
  };
  const numberDisplay = formatPhone(caller.number);
  const script: ScreeningScript = {
    caller: {
      number: caller.number, numberDisplay, location: contact ? 'Saved contact' : 'Incoming call',
      label: contact?.name ?? numberDisplay, recordName: contact?.name ?? numberDisplay, language: lang,
      hue: contact?.hue ?? 250, initials: contact?.initials ?? '?',
    },
    tags: registry ? [{ text: `${registry.reports.toLocaleString('en-IN')} people reported this`, tone: 'bad', icon: 'alert' }] : [{ text: contact ? 'Saved contact' : 'First-time caller', tone: 'neutral' }],
    lines: [], intent: null,
  };
  const row = await prisma.screeningSession.create({
    data: {
      userId: user.id, kind: 'unknown', status: 'RINGING', number: caller.number, numberDisplay,
      location: script.caller.location, label: script.caller.label, tags: script.tags, replies: [],
    },
  });
  const runtime = new ScreeningRuntime(screeningDeps(ctx), row, 'unknown', context, script, contact?.id ?? null, caller.remote);
  ctx.live.screenings.set(row.id, runtime);
  ctx.userEvents.publish(user.id, { type: 'incoming', screening: { ...screeningDto(row), language: lang } });
  return { runtime, context, lang };
}

export async function ownScreening(ctx: AppContext, userId: string, id: string) {
  const row = await ctx.prisma.screeningSession.findFirst({ where: { id, userId } });
  if (!row) throw notFound('Screening');
  return row;
}

export async function liveScreening(ctx: AppContext, userId: string, id: string): Promise<ScreeningRuntime> {
  await ownScreening(ctx, userId, id);
  const rt = ctx.live.screenings.get(id);
  if (!rt || rt.isEnded) throw conflict('CALL_ENDED', 'This call has already ended');
  return rt;
}
