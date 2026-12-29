import type { Prisma, PrismaClient, User } from '@prisma/client';
import { canUseVoice, PLAN_BY_ID, voiceInfo, type BillingCycle, type Me, type PlanId, type PlanUsage, type SettingsPatch, type VoiceId } from '@callmate/shared';
import { settingsDto, userDto } from '../../lib/dto';
import { badRequest, forbidden, notFound } from '../../lib/errors';

/** Settings for a brand-new account: the prototype's defaults, nothing granted yet. */
export const DEFAULT_SETTINGS = {
  languages: ['en'], defaultLanguage: 'en', voice: 'diya', assistantName: null, screeningEnabled: true,
  quietEnabled: false, quietStart: '22:00', quietEnd: '07:00',
  ruleUnknown: 'answer', ruleContacts: 'ring', ruleSpam: 'block',
  listenLive: true, handover: true, keepAudio: true, retentionDays: 30,
  availabilityMode: 'AVAILABLE', availabilityUntil: null, availabilityNote: null,
} satisfies Omit<Prisma.SettingsUncheckedCreateInput, 'userId'>;

/** Compute real-time monthly AI minute usage (billed per second, excluding silent spam blocks) + call counts. */
export async function computePlanUsage(prisma: PrismaClient, user: User): Promise<PlanUsage> {
  const planId = (user.planId in PLAN_BY_ID ? user.planId : 'starter') as PlanId;
  const billingCycle = (user.billingCycle === 'annual' ? 'annual' : 'monthly') as BillingCycle;
  const def = PLAN_BY_ID[planId];
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));

  const [calls, silentSpamCount] = await Promise.all([
    prisma.call.findMany({
      where: { userId: user.id, startedAt: { gte: monthStart }, answered: true },
      select: { kind: true, durationSec: true },
    }),
    prisma.spamBlockEvent.count({
      where: { userId: user.id, createdAt: { gte: monthStart } },
    }),
  ]);

  let talkSec = 0;
  let screenedThisMonth = 0;
  let outboundThisMonth = 0;
  for (const c of calls) {
    if (c.kind === 'in') {
      screenedThisMonth++;
      talkSec += c.durationSec;
    } else if (c.kind === 'out') {
      outboundThisMonth++;
      talkSec += c.durationSec;
    } else if (c.kind === 'spam') {
      // AI-handled spam brush-off uses ~15-20s of talk time; silent blocks have no Call row and cost 0s
      talkSec += Math.min(c.durationSec, 20);
    }
  }

  const baseMinutes = def.aiMinutesPerMonth;
  const topUpMinutes = user.topUpMinutes ?? 0;
  const totalMinutes = baseMinutes + topUpMinutes;
  const usedMinutes = Math.round((talkSec / 60) * 10) / 10;
  const remainingMinutes = Math.max(0, Math.round((totalMinutes - usedMinutes) * 10) / 10);

  return {
    planId,
    billingCycle,
    totalMinutes,
    baseMinutes,
    topUpMinutes,
    usedMinutes,
    remainingMinutes,
    screenedThisMonth,
    outboundThisMonth,
    spamBlockedThisMonth: silentSpamCount,
    renewsAt: nextMonth.toISOString(),
  };
}

export async function loadMe(prisma: PrismaClient, userId: string): Promise<Me> {
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { settings: true } });
  if (!user?.settings) throw notFound('User');
  const plan = await computePlanUsage(prisma, user);
  return { user: userDto(user), settings: settingsDto(user.settings), plan };
}

export async function loadSettings(prisma: PrismaClient, user: User) {
  const s = await prisma.settings.findUnique({ where: { userId: user.id } });
  if (!s) throw notFound('Settings');
  return s;
}

type SettingsFields = Omit<SettingsPatch, 'disclosureLocked' | 'recordingNoticeLocked' | 'confirmBeforeCallLocked'>;

/** SettingsPatch (contract shape) → settings columns. */
export function settingsData(p: SettingsFields): Prisma.SettingsUpdateInput {
  const d: Prisma.SettingsUpdateInput = {};
  if (p.languages) d.languages = p.languages;
  if (p.defaultLanguage) d.defaultLanguage = p.defaultLanguage;
  if (p.voice) d.voice = p.voice;
  if (p.assistantName !== undefined) {
    const clean = p.assistantName?.replace(/[\r\n]+/g, ' ').trim().slice(0, 24) ?? '';
    d.assistantName = clean ? clean : null;
  }
  if (p.screeningEnabled !== undefined) d.screeningEnabled = p.screeningEnabled;
  if (p.quietHours) Object.assign(d, { quietEnabled: p.quietHours.enabled, quietStart: p.quietHours.start, quietEnd: p.quietHours.end });
  if (p.rules) Object.assign(d, { ruleUnknown: p.rules.unknown, ruleContacts: p.rules.contacts, ruleSpam: p.rules.spam });
  if (p.listenLive !== undefined) d.listenLive = p.listenLive;
  if (p.handover !== undefined) d.handover = p.handover;
  if (p.keepAudio !== undefined) d.keepAudio = p.keepAudio;
  if (p.retentionDays !== undefined) d.retentionDays = p.retentionDays;
  if (p.permissions) Object.assign(d, { permScreen: p.permissions.screen, permContacts: p.permissions.contacts, permMic: p.permissions.mic, permNotif: p.permissions.notif });
  if (p.availabilityMode !== undefined) d.availabilityMode = p.availabilityMode;
  if (p.availabilityUntil !== undefined) d.availabilityUntil = p.availabilityUntil ? new Date(p.availabilityUntil) : null;
  if (p.availabilityNote !== undefined) d.availabilityNote = p.availabilityNote;
  return d;
}

/** Cross-field checks the schema can't express. */
export async function validateLanguageChoice(
  prisma: PrismaClient,
  languages: string[],
  defaultLanguage: string,
  voice: string,
  planId?: string,
) {
  if (!languages.includes(defaultLanguage)) throw badRequest('VALIDATION', 'The default language must be one of your languages');
  const [langs, v] = await Promise.all([
    prisma.languageConfig.findMany({ where: { id: { in: languages } } }),
    prisma.voiceConfig.findUnique({ where: { id: voice } }),
  ]);
  const disabled = languages.filter(l => langs.find(c => c.id === l)?.enabled === false);
  if (disabled.length) throw badRequest('LANGUAGE_UNAVAILABLE', `Not available yet: ${disabled.join(', ')}`);
  if (v && !v.enabled) throw badRequest('VOICE_UNAVAILABLE', 'That voice is not available right now');
  if (planId && planId in PLAN_BY_ID && !canUseVoice(planId as PlanId, voice as VoiceId)) {
    const info = voiceInfo(voice);
    const tierName = PLAN_BY_ID[info.minPlan].name;
    throw forbidden('VOICE_LOCKED', `${info.name} requires the ${tierName} plan or higher`);
  }
}
