/** Database rows → shared contract shapes (see callmate-shared/src/schemas.ts). Dates become ISO strings. */
import type {
  BusinessProfile, Call, CallTask, Callback, ContactMemory, FeedItem, FollowUp, Playbook,
  SavedContact, ScreeningSession, Settings, TranscriptLine as TranscriptRow, User,
} from '@prisma/client';
import {
  formatPhone, initialsOf, maskPhone, normalizeVoiceId, type AvailabilityMode, type BusinessModerationStatus,
  type BusinessProfile as BusinessProfileDto, type CallDetail, type CallSummary, type Callback as CallbackDto,
  type Contact, type ContactCategory, type ContactMemory as ContactMemoryDto, type ContactTone,
  type FeedItem as FeedItemDto, type FeedItemType, type LangId, type Playbook as PlaybookDto,
  type RetryPolicy, type Screening, type Task, type TranscriptLine, type User as UserDto,
} from '@callmate/shared';
import type { z } from 'zod';
import type { SettingsZ } from '@callmate/shared';

type SettingsDto = z.infer<typeof SettingsZ>;
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

export function userDto(u: User): UserDto {
  return {
    id: u.id,
    phone: u.phone,
    phoneMasked: u.phone ? maskPhone(u.phone) : (u.email ?? 'Google account'),
    email: u.email ?? null,
    authProvider: (u.authProvider === 'google' ? 'google' : 'phone'),
    displayName: u.displayName,
    initials: initialsOf(u.displayName),
    region: u.region as UserDto['region'],
    nativeRefs: (u.nativeRefs ?? null) as Record<string, string> | null,
    onboarded: u.onboarded,
    consentAt: iso(u.consentAt),
    createdAt: u.createdAt.toISOString(),
  };
}

export function settingsDto(s: Settings): SettingsDto {
  return {
    languages: s.languages as LangId[],
    defaultLanguage: s.defaultLanguage as LangId,
    voice: normalizeVoiceId(s.voice),
    assistantName: s.assistantName ?? null,
    screeningEnabled: s.screeningEnabled,
    quietHours: { enabled: s.quietEnabled, start: s.quietStart, end: s.quietEnd },
    rules: { unknown: s.ruleUnknown, contacts: s.ruleContacts, spam: s.ruleSpam } as SettingsDto['rules'],
    listenLive: s.listenLive, handover: s.handover, keepAudio: s.keepAudio,
    retentionDays: s.retentionDays as SettingsDto['retentionDays'],
    permissions: { screen: s.permScreen, contacts: s.permContacts, mic: s.permMic, notif: s.permNotif },
    availabilityMode: (s.availabilityMode ?? 'AVAILABLE') as AvailabilityMode,
    availabilityUntil: iso(s.availabilityUntil),
    availabilityNote: s.availabilityNote ?? null,
    disclosureLocked: true, recordingNoticeLocked: true, confirmBeforeCallLocked: true,
  };
}

export function contactDto(
  c: SavedContact,
  counts?: { savedMemoryCount?: number; pendingMemoryCount?: number },
): Contact {
  return {
    id: c.id, name: c.name, phone: c.phone, phoneDisplay: formatPhone(c.phone), tag: c.tag,
    language: c.language as LangId, hue: c.hue, initials: c.initials,
    category: (c.category ?? 'PERSONAL') as ContactCategory,
    tone: (c.tone ?? 'WARM') as ContactTone,
    vipBypass: Boolean(c.vipBypass),
    ...(counts?.savedMemoryCount !== undefined ? { savedMemoryCount: counts.savedMemoryCount } : {}),
    ...(counts?.pendingMemoryCount !== undefined ? { pendingMemoryCount: counts.pendingMemoryCount } : {}),
  };
}

export function contactMemoryDto(m: ContactMemory): ContactMemoryDto {
  return {
    id: m.id,
    contactId: m.contactId,
    userId: m.userId,
    fact: m.fact,
    source: m.source,
    status: m.status,
    sourceCallId: m.sourceCallId,
    createdAt: m.createdAt.toISOString(),
    updatedAt: m.updatedAt.toISOString(),
  };
}

export function callbackDto(cb: Callback): CallbackDto {
  const rp = (cb.retryPolicy ?? {}) as Partial<RetryPolicy>;
  return {
    id: cb.id,
    userId: cb.userId,
    contactId: cb.contactId,
    sourceCallId: cb.sourceCallId,
    targetName: cb.targetName,
    targetPhone: cb.targetPhone,
    targetPhoneDisplay: formatPhone(cb.targetPhone),
    reason: cb.reason,
    scheduledFor: cb.scheduledFor.toISOString(),
    mode: cb.mode,
    status: cb.status,
    language: cb.language as LangId,
    plan: Array.isArray(cb.plan) ? (cb.plan as string[]) : [],
    opening: (cb.opening ?? { text: '' }) as CallbackDto['opening'],
    planHash: cb.planHash ?? null,
    confirmedAt: iso(cb.confirmedAt),
    retryPolicy: {
      maxRetries: typeof rp.maxRetries === 'number' ? rp.maxRetries : 2,
      intervalMinutes: typeof rp.intervalMinutes === 'number' ? rp.intervalMinutes : 15,
      attempts: typeof rp.attempts === 'number' ? rp.attempts : 0,
    },
    resultCallId: cb.resultCallId ?? null,
    createdAt: cb.createdAt.toISOString(),
    updatedAt: cb.updatedAt.toISOString(),
  };
}

export function businessProfileDto(bp: BusinessProfile): BusinessProfileDto {
  return {
    userId: bp.userId,
    businessName: bp.businessName,
    category: bp.category,
    city: bp.city,
    locationNote: bp.locationNote ?? null,
    workingHours: bp.workingHours ?? null,
    vibe: bp.vibe ?? null,
    targetCustomers: bp.targetCustomers ?? null,
    greetingContext: bp.greetingContext ?? null,
    enabled: bp.enabled,
    moderationStatus: bp.moderationStatus as BusinessModerationStatus,
    moderationNote: bp.moderationNote ?? null,
    moderatedAt: iso(bp.moderatedAt),
    createdAt: bp.createdAt.toISOString(),
    updatedAt: bp.updatedAt.toISOString(),
  };
}

export function feedItemDto(f: FeedItem): FeedItemDto {
  return {
    id: f.id,
    userId: f.userId,
    type: f.type as FeedItemType,
    title: f.title,
    content: f.content,
    priceHint: f.priceHint ?? null,
    active: f.active,
    sortOrder: f.sortOrder,
    createdAt: f.createdAt.toISOString(),
    updatedAt: f.updatedAt.toISOString(),
  };
}

export function playbookDto(p: Playbook): PlaybookDto {
  return {
    id: p.id,
    slug: p.slug,
    title: p.title,
    category: p.category,
    description: p.description,
    goalTemplate: p.goalTemplate,
    defaultPlan: Array.isArray(p.defaultPlan) ? (p.defaultPlan as string[]) : [],
    suggestedCategory: (p.suggestedCategory ?? null) as ContactCategory | null,
    defaultLanguage: (p.defaultLanguage === 'auto' ? 'auto' : p.defaultLanguage) as LangId | 'auto',
    badge: p.badge ?? null,
    active: p.active,
    sortOrder: p.sortOrder,
    usageCount: p.usageCount,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

export function callSummaryDto(c: Call): CallSummary {
  return {
    id: c.id, kind: c.kind as CallSummary['kind'], name: c.name, number: c.number, numberDisplay: c.numberDisplay,
    contactId: c.contactId, hue: c.hue, initials: c.initials, startedAt: c.startedAt.toISOString(),
    durationSec: c.durationSec, language: c.language as LangId, summary: c.summary,
    points: c.points as CallSummary['points'],
  };
}

export function callDetailDto(
  c: Call & { followUps: FollowUp[] },
  opts: {
    blocked: boolean;
    audioAvailable: boolean;
    callbacks?: Callback[];
    suggestedMemories?: ContactMemory[];
  },
): CallDetail {
  return {
    ...callSummaryDto(c),
    followUps: [...c.followUps].sort((a, b) => a.idx - b.idx).map(f => ({ id: f.id, text: f.text, done: f.done })),
    feedback: (c.feedback ?? null) as CallDetail['feedback'],
    hasAudio: opts.audioAvailable,
    audioExpiresAt: opts.audioAvailable ? iso(c.audioExpiresAt) : null,
    transcriptExpiresAt: iso(c.transcriptExpiresAt),
    blocked: opts.blocked,
    spam: c.kind === 'spam' && c.spamCategory ? { category: c.spamCategory, reports: c.spamReports ?? 0 } : null,
    ...(opts.callbacks ? { callbacks: opts.callbacks.map(callbackDto) } : {}),
    ...(opts.suggestedMemories ? { suggestedMemories: opts.suggestedMemories.map(contactMemoryDto) } : {}),
  };
}

export function taskDto(t: CallTask & { contact: SavedContact }): Task {
  return {
    id: t.id, status: t.status, contact: contactDto(t.contact), goal: t.goal, language: t.language as LangId,
    plan: t.plan as string[], opening: t.opening as Task['opening'], planHash: t.planHash,
    listenLive: t.listenLive, handover: t.handover, confirmedAt: iso(t.confirmedAt), callId: t.callId,
    createdAt: t.createdAt.toISOString(),
  };
}

export function screeningDto(s: ScreeningSession): Screening {
  return {
    id: s.id, kind: s.kind as Screening['kind'], status: s.status, number: s.number, numberDisplay: s.numberDisplay,
    location: s.location, label: s.label, tags: s.tags as Screening['tags'], intent: (s.intent ?? null) as Screening['intent'],
    replies: s.replies as Screening['replies'], callId: s.callId, startedAt: s.startedAt.toISOString(),
  };
}

export function transcriptLineDto(l: TranscriptRow): TranscriptLine {
  return {
    who: l.who as TranscriptLine['who'], ...(l.name ? { name: l.name } : {}), text: l.text,
    ...(l.tr ? { tr: l.tr } : {}), ...(l.atSec != null ? { atSec: l.atSec } : {}),
  };
}
