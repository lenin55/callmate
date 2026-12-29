/**
 * API contract: request/response schemas shared by callmate-api, callmate-app and callmate-admin.
 * The full endpoint list lives in docs/api-contract.md. Change both together.
 */
import { z } from 'zod';
import {
  AVAILABILITY_MODES, BILLING_CYCLES, BUSINESS_MODERATION_STATUSES, CALLBACK_MODES, CALLBACK_STATUSES,
  CONTACT_CATEGORIES, CONTACT_TONES, FEED_ITEM_TYPES, LANG_IDS, MEMORY_SOURCES, MEMORY_STATUSES,
  PLAN_IDS, REGIONS, TONE_IDS, TOPUP_IDS, VOICE_IDS,
} from './constants';

export const LangIdZ = z.enum(LANG_IDS);
export const VoiceIdZ = z.enum(VOICE_IDS);
export const ToneIdZ = z.enum(TONE_IDS);
export const RegionZ = z.enum(REGIONS);
export const PlanIdZ = z.enum(PLAN_IDS);
export const BillingCycleZ = z.enum(BILLING_CYCLES);
export const TopUpIdZ = z.enum(TOPUP_IDS);
export const AvailabilityModeZ = z.enum(AVAILABILITY_MODES);
export const ContactCategoryZ = z.enum(CONTACT_CATEGORIES);
export const ContactToneZ = z.enum(CONTACT_TONES);
export const CallbackModeZ = z.enum(CALLBACK_MODES);
export const CallbackStatusZ = z.enum(CALLBACK_STATUSES);
export const MemorySourceZ = z.enum(MEMORY_SOURCES);
export const MemoryStatusZ = z.enum(MEMORY_STATUSES);
export const FeedItemTypeZ = z.enum(FEED_ITEM_TYPES);
export const BusinessModerationStatusZ = z.enum(BUSINESS_MODERATION_STATUSES);
/** E.164, e.g. +919840011223. Indian (+91) numbers must have exactly 10 digits after +91; other countries 8–15 digits. */
export const PhoneZ = z.string().regex(/^(?:\+91\d{10}|\+(?!91)[1-9]\d{7,14})$/, 'Use international format, e.g. +919876543210');

/* ---------------- errors ---------------- */
export const ApiErrorZ = z.object({ error: z.object({ code: z.string(), message: z.string(), details: z.unknown().optional() }) });
export type ApiError = z.infer<typeof ApiErrorZ>;

/* ---------------- auth ---------------- */
export const OtpRequestZ = z.object({ phone: PhoneZ });
export const OtpRequestResZ = z.object({ requestId: z.string(), expiresInSec: z.number(), devCode: z.string().optional() });
export const OtpVerifyZ = z.object({ requestId: z.string(), code: z.string().regex(/^\d{6}$/) });
export const GoogleAuthZ = z.object({
  idToken: z.string().min(10).optional(),
  accessToken: z.string().min(10).optional(),
}).refine(v => Boolean(v.idToken || v.accessToken), 'idToken or accessToken required');

/* ---------------- user + settings ---------------- */
export const ScreeningRulesZ = z.object({
  unknown: z.enum(['answer', 'message', 'ring']),
  contacts: z.enum(['ring', 'answer']),
  spam: z.enum(['block', 'answer', 'ring']),
});
export const QuietHoursZ = z.object({
  enabled: z.boolean(),
  start: z.string().regex(/^\d{2}:\d{2}$/), // '22:00'
  end: z.string().regex(/^\d{2}:\d{2}$/),   // '07:00'
});
export const PermissionsZ = z.object({ screen: z.boolean(), contacts: z.boolean(), mic: z.boolean(), notif: z.boolean() });
export const RetentionDaysZ = z.union([z.literal(7), z.literal(30), z.literal(90)]);

export const SettingsZ = z.object({
  languages: z.array(LangIdZ).min(1),
  defaultLanguage: LangIdZ,
  voice: VoiceIdZ,
  assistantName: z.string().max(24).nullable(),
  screeningEnabled: z.boolean(),
  quietHours: QuietHoursZ,
  rules: ScreeningRulesZ,
  listenLive: z.boolean(),
  handover: z.boolean(),
  keepAudio: z.boolean(),
  retentionDays: RetentionDaysZ,
  permissions: PermissionsZ,
  availabilityMode: AvailabilityModeZ,
  availabilityUntil: z.string().nullable(),
  availabilityNote: z.string().max(160).nullable(),
  /** Locked on. Present so clients can render it; the API rejects attempts to set them false. */
  disclosureLocked: z.literal(true),
  recordingNoticeLocked: z.literal(true),
  confirmBeforeCallLocked: z.literal(true),
});
export type Settings = z.infer<typeof SettingsZ>;
export const SettingsPatchZ = SettingsZ.omit({ disclosureLocked: true, recordingNoticeLocked: true, confirmBeforeCallLocked: true }).partial()
  .extend({ disclosureLocked: z.literal(true).optional(), recordingNoticeLocked: z.literal(true).optional(), confirmBeforeCallLocked: z.literal(true).optional() });
export type SettingsPatch = z.infer<typeof SettingsPatchZ>;

export const UserZ = z.object({
  id: z.string(),
  phone: PhoneZ.nullable(),
  phoneMasked: z.string(), // '+91 ••••• ••421' or Google email
  email: z.string().email().nullable().optional(),
  authProvider: z.enum(['phone', 'google']).optional(),
  displayName: z.string(),
  initials: z.string(),
  region: RegionZ,
  nativeRefs: z.record(z.string(), z.string()).nullable(),
  onboarded: z.boolean(),
  consentAt: z.string().nullable(), // recording/transcript consent accepted (ISO)
  createdAt: z.string(),
});
export type User = z.infer<typeof UserZ>;

export const PlanUsageZ = z.object({
  planId: PlanIdZ,
  billingCycle: BillingCycleZ,
  /** Included base minutes from the active tier + any purchased top-up booster minutes. */
  totalMinutes: z.number(),
  baseMinutes: z.number(),
  topUpMinutes: z.number(),
  /** Minutes consumed this calendar month (rounded to 1 decimal, billed per second). */
  usedMinutes: z.number(),
  remainingMinutes: z.number(),
  /** Calls made/screened/blocked this calendar month. */
  screenedThisMonth: z.number().int(),
  outboundThisMonth: z.number().int(),
  spamBlockedThisMonth: z.number().int(),
  renewsAt: z.string(),
});
export type PlanUsage = z.infer<typeof PlanUsageZ>;

export const PlanUpgradeZ = z.object({
  planId: PlanIdZ,
  billingCycle: BillingCycleZ.default('monthly'),
});
export type PlanUpgrade = z.infer<typeof PlanUpgradeZ>;

export const PlanTopUpZ = z.object({
  topUpId: TopUpIdZ,
});
export type PlanTopUp = z.infer<typeof PlanTopUpZ>;

export const MeZ = z.object({ user: UserZ, settings: SettingsZ, plan: PlanUsageZ.optional() });
export type Me = z.infer<typeof MeZ>;
export const ProfilePatchZ = z.object({ displayName: z.string().trim().min(1).max(60).optional(), nativeRefs: z.record(LangIdZ, z.string().max(60)).optional() });
export const OnboardingCompleteZ = z.object({
  languages: z.array(LangIdZ).min(1), defaultLanguage: LangIdZ, voice: VoiceIdZ,
  assistantName: z.string().max(24).nullable().optional(),
  permissions: PermissionsZ, consent: z.literal(true),
});
export const AuthResZ = z.object({ token: z.string(), isNew: z.boolean(), me: MeZ });
export type AuthRes = z.infer<typeof AuthResZ>;

/* ---------------- contacts ---------------- */
/** Saved contacts are people the user asked Callmate to call (the server must know the number to dial). */
export const ContactZ = z.object({
  id: z.string(), name: z.string(), phone: PhoneZ, phoneDisplay: z.string(),
  tag: z.string().nullable(), language: LangIdZ, hue: z.number().int(), initials: z.string(),
  category: ContactCategoryZ, tone: ContactToneZ, vipBypass: z.boolean(),
  savedMemoryCount: z.number().int().optional(),
  pendingMemoryCount: z.number().int().optional(),
});
export type Contact = z.infer<typeof ContactZ>;
export const ContactCreateZ = z.object({
  name: z.string().trim().min(1).max(80),
  phone: PhoneZ,
  tag: z.string().max(40).optional(),
  language: LangIdZ.optional(),
  category: ContactCategoryZ.optional(),
  tone: ContactToneZ.optional(),
  vipBypass: z.boolean().optional(),
});
export const ContactPatchZ = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  phone: PhoneZ.optional(),
  tag: z.string().max(40).nullable().optional(),
  language: LangIdZ.optional(),
  category: ContactCategoryZ.optional(),
  tone: ContactToneZ.optional(),
  vipBypass: z.boolean().optional(),
});
export type ContactPatch = z.infer<typeof ContactPatchZ>;

export const ContactMemoryZ = z.object({
  id: z.string(),
  contactId: z.string(),
  userId: z.string(),
  fact: z.string(),
  source: MemorySourceZ,
  status: MemoryStatusZ,
  sourceCallId: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type ContactMemory = z.infer<typeof ContactMemoryZ>;
export const ContactMemoryCreateZ = z.object({ fact: z.string().trim().min(2).max(280) });
export const ContactMemoryPatchZ = z.object({
  fact: z.string().trim().min(2).max(280).optional(),
  status: z.enum(['SAVED', 'DISMISSED']).optional(),
}).refine(v => v.fact !== undefined || v.status !== undefined, 'fact or status required');

/**
 * Device address-book sync for screening ("is this caller a contact?"). Only salted SHA-256 hashes of E.164
 * numbers are sent; no names. The salt comes from GET /v1/contacts/salt so hashes are per-user.
 */
export const ContactSyncZ = z.object({ hashes: z.array(z.string().regex(/^[a-f0-9]{64}$/)).max(5000), replace: z.boolean().default(true) });
export const ContactSyncResZ = z.object({ stored: z.number(), salt: z.string() });

export const ContactBulkImportZ = z.object({
  contacts: z.array(ContactCreateZ).min(1).max(200),
  replaceDemo: z.boolean().default(false),
});
export type ContactBulkImport = z.infer<typeof ContactBulkImportZ>;
export const ContactBulkImportResZ = z.object({
  imported: z.number().int(),
  removedDemo: z.number().int(),
  items: z.array(ContactZ),
});
export type ContactBulkImportRes = z.infer<typeof ContactBulkImportResZ>;
export const ClearDemoContactsResZ = z.object({
  deletedContacts: z.number().int(),
});
export type ClearDemoContactsRes = z.infer<typeof ClearDemoContactsResZ>;

/* ---------------- calls (history) ---------------- */
export const CallKindZ = z.enum(['out', 'in', 'spam']);
export type CallKind = z.infer<typeof CallKindZ>;
export const SpeakerZ = z.enum(['cm', 'them', 'sys', 'you']);
export const TranscriptLineZ = z.object({ who: SpeakerZ, name: z.string().optional(), text: z.string(), tr: z.string().optional(), atSec: z.number().optional() });
export type TranscriptLine = z.infer<typeof TranscriptLineZ>;
export const FollowUpZ = z.object({ id: z.string(), text: z.string(), done: z.boolean() });
export const PointZ = z.object({ label: z.string(), value: z.string() });

export const CallSummaryZ = z.object({
  id: z.string(), kind: CallKindZ, name: z.string(), number: z.string(), numberDisplay: z.string(),
  contactId: z.string().nullable(), hue: z.number().int().nullable(), initials: z.string().nullable(),
  startedAt: z.string(), durationSec: z.number().int(), language: LangIdZ,
  summary: z.string(), points: z.array(PointZ),
});
export type CallSummary = z.infer<typeof CallSummaryZ>;
/* ---------------- callbacks ---------------- */
export const RetryPolicyZ = z.object({
  maxRetries: z.number().int().min(0).max(5).default(2),
  intervalMinutes: z.number().int().min(5).max(1440).default(15),
  attempts: z.number().int().min(0).default(0),
});
export type RetryPolicy = z.infer<typeof RetryPolicyZ>;

export const CallbackZ = z.object({
  id: z.string(),
  userId: z.string(),
  contactId: z.string().nullable(),
  sourceCallId: z.string().nullable(),
  targetName: z.string(),
  targetPhone: PhoneZ,
  targetPhoneDisplay: z.string(),
  reason: z.string(),
  scheduledFor: z.string(),
  mode: CallbackModeZ,
  status: CallbackStatusZ,
  language: LangIdZ,
  plan: z.array(z.string()),
  opening: z.object({ text: z.string(), tr: z.string().optional() }),
  planHash: z.string().nullable(),
  confirmedAt: z.string().nullable(),
  retryPolicy: RetryPolicyZ,
  resultCallId: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Callback = z.infer<typeof CallbackZ>;

export const CallbackPreviewZ = z.object({
  contactId: z.string().optional(),
  targetName: z.string().trim().min(1).max(80),
  targetPhone: PhoneZ,
  reason: z.string().trim().min(4).max(600),
  language: z.union([LangIdZ, z.literal('auto')]).default('auto'),
});
export const CallbackPreviewResZ = z.object({
  language: LangIdZ,
  plan: z.array(z.string()),
  opening: z.object({ text: z.string(), tr: z.string().optional() }),
  planHash: z.string(),
});

export const CallbackCreateZ = z.object({
  contactId: z.string().optional(),
  sourceCallId: z.string().optional(),
  targetName: z.string().trim().min(1).max(80),
  targetPhone: PhoneZ,
  reason: z.string().trim().min(4).max(600),
  scheduledFor: z.string().datetime(),
  mode: CallbackModeZ.default('REMIND'),
  language: z.union([LangIdZ, z.literal('auto')]).default('auto'),
  planHash: z.string().optional(),
  holdMs: z.number().int().min(0).optional(),
  retryPolicy: RetryPolicyZ.partial().optional(),
});

export const CallbackConfirmZ = z.object({
  mode: CallbackModeZ.default('REMIND'),
  scheduledFor: z.string().datetime().optional(),
  reason: z.string().trim().min(4).max(600).optional(),
  planHash: z.string().optional(),
  holdMs: z.number().int().min(0).optional(),
  retryPolicy: RetryPolicyZ.partial().optional(),
});

export const CallbackRescheduleZ = z.object({
  scheduledFor: z.string().datetime(),
  reason: z.string().trim().min(4).max(600).optional(),
});

export const CallbackTriggerZ = z.object({
  planHash: z.string().optional(),
  holdMs: z.number().int().min(0).optional(),
});

export const CallbackListResZ = z.object({
  items: z.array(CallbackZ),
  counts: z.object({
    suggested: z.number().int(),
    scheduled: z.number().int(),
    dialling: z.number().int(),
    completed: z.number().int(),
    cancelled: z.number().int(),
    missed: z.number().int(),
  }),
});

export const ContactTimelineZ = z.object({
  contact: ContactZ,
  memories: z.array(ContactMemoryZ),
  calls: z.array(CallSummaryZ),
  openFollowUps: z.array(z.object({
    id: z.string(),
    callId: z.string(),
    callName: z.string(),
    text: z.string(),
    done: z.boolean(),
    startedAt: z.string(),
  })),
  callbacks: z.array(CallbackZ),
});
export type ContactTimeline = z.infer<typeof ContactTimelineZ>;

export const CallDetailZ = CallSummaryZ.extend({
  followUps: z.array(FollowUpZ),
  feedback: z.enum(['up', 'down']).nullable(),
  hasAudio: z.boolean(),
  audioExpiresAt: z.string().nullable(),
  transcriptExpiresAt: z.string().nullable(),
  blocked: z.boolean(),
  spam: z.object({ category: z.string(), reports: z.number() }).nullable(),
  callbacks: z.array(CallbackZ).optional(),
  suggestedMemories: z.array(ContactMemoryZ).optional(),
});
export type CallDetail = z.infer<typeof CallDetailZ>;
export const CallListQueryZ = z.object({ kind: z.enum(['all', 'out', 'in', 'spam']).default('all'), q: z.string().optional(), cursor: z.string().optional(), limit: z.coerce.number().int().min(1).max(100).default(50) });
export const CallListResZ = z.object({ items: z.array(CallSummaryZ), counts: z.object({ all: z.number(), in: z.number(), out: z.number(), spam: z.number() }), nextCursor: z.string().nullable() });
export const TranscriptResZ = z.object({ language: LangIdZ, lines: z.array(TranscriptLineZ), translated: z.boolean() });
export const FeedbackZ = z.object({ rating: z.enum(['up', 'down']), note: z.string().max(500).optional() });
export const FollowUpPatchZ = z.object({ done: z.boolean() });

export const HomeResZ = z.object({
  greetingName: z.string(),
  stats: z.object({ screenedToday: z.number(), spamBlockedToday: z.number(), madeToday: z.number() }),
  today: z.array(CallSummaryZ),
});
export type HomeRes = z.infer<typeof HomeResZ>;

/* ---------------- outbound call tasks ---------------- */
export const TaskStatusZ = z.enum(['DRAFT', 'PLANNED', 'CONFIRMED', 'DIALLING', 'RINGING', 'IN_PROGRESS', 'COMPLETED', 'ENDED', 'CANCELLED', 'FAILED']);
export type TaskStatus = z.infer<typeof TaskStatusZ>;
export const TaskCreateZ = z.object({
  contactId: z.string(),
  goal: z.string().trim().min(4).max(600),
  language: z.union([LangIdZ, z.literal('auto')]).default('auto'),
  listenLive: z.boolean().optional(),
  handover: z.boolean().optional(),
});
export const TaskPatchZ = TaskCreateZ.partial();
export const PlanPreviewZ = z.object({ contactId: z.string().optional(), goal: z.string().max(600) });
export const PlanPreviewResZ = z.object({ plan: z.array(z.string()) });
export const TaskZ = z.object({
  id: z.string(), status: TaskStatusZ, contact: ContactZ, goal: z.string(), language: LangIdZ,
  plan: z.array(z.string()),
  /** Rendered by the server from the locked template. Always the first thing said. */
  opening: z.object({ text: z.string(), tr: z.string().optional() }),
  /** Hash of plan + opening + number. Must be echoed back to confirm, so the user confirms exactly this. */
  planHash: z.string(),
  listenLive: z.boolean(), handover: z.boolean(),
  confirmedAt: z.string().nullable(), callId: z.string().nullable(), createdAt: z.string(),
});
export type Task = z.infer<typeof TaskZ>;
export const CallbackTriggerResZ = z.object({ callback: CallbackZ, task: TaskZ });
/** The explicit confirmation step. The server refuses to dial without it (and without holdMs >= 1000). */
export const TaskConfirmZ = z.object({ planHash: z.string(), holdMs: z.number().int().min(0) });
export const InstructZ = z.object({ text: z.string().trim().min(1).max(200) });
export const ListenZ = z.object({ on: z.boolean() });
export const TaskSpeakZ = z.object({ text: z.string().trim().min(1).max(600), detectedLanguage: LangIdZ.optional() });
export const TaskSpeakResZ = z.object({ replyText: z.string(), replyTranslation: z.string().optional(), done: z.boolean(), language: LangIdZ.optional() });

/* ---------------- in-app voice (TTS / STT) ---------------- */
export const VoiceTtsZ = z.object({
  text: z.string().trim().min(1).max(500),
  language: LangIdZ.default('en'),
  voice: z.string().max(40).optional(),
  tone: ToneIdZ.optional(),
});
export const VoiceTtsResZ = z.object({ audioBase64: z.string().nullable(), contentType: z.string() });
export const VoiceSttZ = z.object({
  audioBase64: z.string().min(1).max(10_000_000),
  language: LangIdZ.optional(),
  mimeType: z.string().max(80).optional(),
});
export const VoiceSttResZ = z.object({ transcript: z.string(), languageCode: z.string().nullable() });

/* ---------------- incoming screening ---------------- */
export const ScreeningStatusZ = z.enum(['RINGING', 'SCREENING', 'AWAITING_USER', 'REPLYING', 'USER_ON_CALL', 'ENDED']);
export const ScreeningZ = z.object({
  id: z.string(), kind: z.enum(['unknown', 'spam']), status: ScreeningStatusZ,
  number: z.string(), numberDisplay: z.string(), location: z.string(), label: z.string(),
  tags: z.array(z.object({ text: z.string(), tone: z.enum(['neutral', 'ok', 'bad']), icon: z.string().optional() })),
  intent: z.object({ callerName: z.string(), org: z.string().nullable(), reason: z.string(), html: z.string().optional() }).nullable(),
  replies: z.array(z.object({ key: z.string(), label: z.string() })),
  language: LangIdZ.optional(),
  callId: z.string().nullable(), startedAt: z.string(),
});
export type Screening = z.infer<typeof ScreeningZ>;
export const ScreeningReplyZ = z.object({ key: z.string().optional(), text: z.string().trim().max(200).optional() }).refine(v => v.key || v.text, 'key or text required');
export const SimulateIncomingZ = z.object({
  kind: z.enum(['unknown', 'spam']),
  language: LangIdZ.optional(),
  contactId: z.string().optional(),
});

/* ---------------- spam ---------------- */
export const SpamCategoryZ = z.enum(['telemarketing', 'loans', 'fraud', 'insurance', 'credit_card', 'real_estate', 'other']);
export const SPAM_CATEGORY_LABEL: Record<z.infer<typeof SpamCategoryZ>, string> = {
  telemarketing: 'Telemarketing', loans: 'Loan offers', fraud: 'Fraud risk · asked for OTP', insurance: 'Insurance sales',
  credit_card: 'Credit card sales', real_estate: 'Real estate', other: 'Other',
};
export const SpamLookupResZ = z.object({ number: z.string(), isSpam: z.boolean(), category: SpamCategoryZ.nullable(), label: z.string().nullable(), reports: z.number(), blockedByMe: z.boolean() });
export const SpamReportZ = z.object({ number: PhoneZ, category: SpamCategoryZ, note: z.string().max(300).optional(), callId: z.string().optional() });
export const BlockZ = z.object({ number: PhoneZ });
export const SpamStatsResZ = z.object({
  week: z.array(z.number()).length(7), // rolling last 7 days in IST, oldest first; week[6] = today (see docs)
  weekLabels: z.array(z.string()).length(7), // weekday initials for each day, e.g. ['T','F','S','S','M','T','W']
  todayIndex: z.number().int().min(0).max(6),
  total: z.number(),
  byCategory: z.array(z.object({ category: SpamCategoryZ, label: z.string(), count: z.number() })),
  recent: z.array(CallSummaryZ),
});
export type SpamStats = z.infer<typeof SpamStatsResZ>;

/* ---------------- privacy ---------------- */
export const DeleteCallDataResZ = z.object({ deletedCalls: z.number() });

/* ---------------- business profile & knowledge feed ("Callmate Brief") ---------------- */
export const FeedItemZ = z.object({
  id: z.string(),
  userId: z.string(),
  type: FeedItemTypeZ,
  title: z.string(),
  content: z.string(),
  priceHint: z.string().nullable(),
  active: z.boolean(),
  sortOrder: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type FeedItem = z.infer<typeof FeedItemZ>;

export const FeedItemCreateZ = z.object({
  type: FeedItemTypeZ,
  title: z.string().trim().min(2).max(80),
  content: z.string().trim().min(3).max(400),
  priceHint: z.string().trim().max(40).nullable().optional(),
  active: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(1000).optional(),
});

export const FeedItemPatchZ = z.object({
  type: FeedItemTypeZ.optional(),
  title: z.string().trim().min(2).max(80).optional(),
  content: z.string().trim().min(3).max(400).optional(),
  priceHint: z.string().trim().max(40).nullable().optional(),
  active: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(1000).optional(),
});

export const BusinessProfileZ = z.object({
  userId: z.string(),
  businessName: z.string(),
  category: z.string(),
  city: z.string(),
  locationNote: z.string().nullable(),
  workingHours: z.string().nullable(),
  vibe: z.string().nullable(),
  targetCustomers: z.string().nullable(),
  greetingContext: z.string().nullable(),
  enabled: z.boolean(),
  moderationStatus: BusinessModerationStatusZ,
  moderationNote: z.string().nullable(),
  moderatedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type BusinessProfile = z.infer<typeof BusinessProfileZ>;

export const BusinessProfileUpsertZ = z.object({
  businessName: z.string().trim().min(2).max(80),
  category: z.string().trim().min(2).max(60),
  city: z.string().trim().min(2).max(60),
  locationNote: z.string().trim().max(160).nullable().optional(),
  workingHours: z.string().trim().max(100).nullable().optional(),
  vibe: z.string().trim().max(100).nullable().optional(),
  targetCustomers: z.string().trim().max(160).nullable().optional(),
  greetingContext: z.string().trim().max(240).nullable().optional(),
  enabled: z.boolean().default(true),
});

export const BusinessProfileGenerateZ = z.object({
  businessName: z.string().trim().min(2).max(80).optional(),
  category: z.string().trim().min(2).max(60),
  city: z.string().trim().min(2).max(60),
  targetCustomers: z.string().trim().min(2).max(160),
  vibe: z.string().trim().min(2).max(80),
  save: z.boolean().optional(),
});

export const BusinessProfileResZ = z.object({
  profile: BusinessProfileZ.nullable(),
  items: z.array(FeedItemZ),
});
export type BusinessProfileRes = z.infer<typeof BusinessProfileResZ>;

export const BusinessProfileDraftResZ = z.object({
  profile: BusinessProfileUpsertZ,
  items: z.array(FeedItemCreateZ),
  saved: z.boolean(),
});

/* ---------------- solopreneur playbooks & action hub ---------------- */
export const PlaybookZ = z.object({
  id: z.string(),
  slug: z.string(),
  title: z.string(),
  category: z.string(),
  description: z.string(),
  goalTemplate: z.string(),
  defaultPlan: z.array(z.string()),
  suggestedCategory: ContactCategoryZ.nullable(),
  defaultLanguage: z.union([LangIdZ, z.literal('auto')]),
  badge: z.string().nullable(),
  active: z.boolean(),
  sortOrder: z.number().int(),
  usageCount: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Playbook = z.infer<typeof PlaybookZ>;

export const PlaybookUpsertZ = z.object({
  slug: z.string().trim().min(2).max(60).regex(/^[a-z0-9-]+$/).optional(),
  title: z.string().trim().min(2).max(80),
  category: z.string().trim().min(2).max(40),
  description: z.string().trim().min(4).max(240),
  goalTemplate: z.string().trim().min(6).max(600),
  defaultPlan: z.array(z.string().trim().min(2).max(120)).min(1).max(5),
  suggestedCategory: ContactCategoryZ.nullable().optional(),
  defaultLanguage: z.union([LangIdZ, z.literal('auto')]).default('auto'),
  badge: z.string().trim().max(32).nullable().optional(),
  active: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(1000).default(0),
});
export const PlaybookPatchZ = PlaybookUpsertZ.partial();

export const ActionHubResZ = z.object({
  upcomingCallbacks: z.array(CallbackZ),
  pendingFollowUps: z.array(z.object({
    id: z.string(),
    callId: z.string(),
    callName: z.string(),
    callNumberDisplay: z.string(),
    contactId: z.string().nullable(),
    startedAt: z.string(),
    text: z.string(),
    done: z.boolean(),
  })),
  pendingMemories: z.array(ContactMemoryZ.extend({ contactName: z.string() })),
  counts: z.object({
    callbacksDue: z.number().int(),
    callbacksSuggested: z.number().int(),
    openFollowUps: z.number().int(),
    pendingMemories: z.number().int(),
  }),
});
export type ActionHubRes = z.infer<typeof ActionHubResZ>;

/* ---------------- admin ---------------- */
export const AdminLoginZ = z.object({ email: z.string().trim().min(1).max(128), password: z.string().min(8) }); // `email` is the login identifier: 'admin' or a full admin email
export const AdminRoleZ = z.enum(['ADMIN', 'SUPPORT']);
export const AdminZ = z.object({ id: z.string(), email: z.string(), name: z.string(), role: AdminRoleZ });
/** Admin password change. The new password must be 12+ characters and differ from the current one. */
export const ADMIN_PASSWORD_MIN = 12;
export const AdminPasswordChangeZ = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(ADMIN_PASSWORD_MIN, `Use at least ${ADMIN_PASSWORD_MIN} characters`).max(128),
}).refine(v => v.newPassword !== v.currentPassword, { message: 'The new password must be different', path: ['newPassword'] });
export const AdminAuthResZ = z.object({ token: z.string(), admin: AdminZ });
export const AdminMetricsZ = z.object({
  users: z.object({ total: z.number(), onboarded: z.number(), activeToday: z.number(), new7d: z.number() }),
  calls: z.object({ today: z.number(), out: z.number(), in: z.number(), spam: z.number(), avgDurationSec: z.number() }),
  tasks: z.object({ confirmed: z.number(), completed: z.number(), cancelled: z.number(), successRate: z.number() }),
  spam: z.object({ numbers: z.number(), pendingReports: z.number(), blocks: z.number() }),
  daily: z.array(z.object({ date: z.string(), out: z.number(), in: z.number(), spam: z.number() })), // last 14 days
  languages: z.array(z.object({ language: LangIdZ, calls: z.number() })),
  availability: z.array(z.object({ mode: AvailabilityModeZ, count: z.number().int() })).optional(),
  solopreneur: z.object({
    totalContacts: z.number().int(),
    vipContacts: z.number().int(),
    contactsByCategory: z.object({
      CLIENT: z.number().int(),
      LEAD: z.number().int(),
      VENDOR: z.number().int(),
      VIP: z.number().int(),
      TEAM: z.number().int(),
      PERSONAL: z.number().int(),
    }),
    memoriesSaved: z.number().int(),
    memoriesSuggested: z.number().int(),
    memoriesDismissed: z.number().int(),
    callbacksTotal: z.number().int(),
    callbacksSuggested: z.number().int(),
    callbacksScheduled: z.number().int(),
    callbacksCompleted: z.number().int(),
    callbacksMissed: z.number().int(),
    businessProfilesActive: z.number().int(),
    businessProfilesFlagged: z.number().int(),
    playbooksActive: z.number().int(),
  }).optional(),
});
export const AdminCallbackZ = z.object({
  id: z.string(),
  userId: z.string(),
  userName: z.string(),
  userPhoneMasked: z.string(),
  targetName: z.string(),
  targetPhoneMasked: z.string(),
  reason: z.string(),
  scheduledFor: z.string(),
  mode: CallbackModeZ,
  status: CallbackStatusZ,
  language: LangIdZ,
  confirmedAt: z.string().nullable(),
  createdAt: z.string(),
});
export const AdminBusinessProfileZ = z.object({
  userId: z.string(),
  userName: z.string(),
  userPhoneMasked: z.string(),
  businessName: z.string(),
  category: z.string(),
  city: z.string(),
  workingHours: z.string().nullable(),
  enabled: z.boolean(),
  moderationStatus: BusinessModerationStatusZ,
  moderationNote: z.string().nullable(),
  moderatedAt: z.string().nullable(),
  feedCount: z.number().int(),
  feedPreview: z.array(z.object({ type: FeedItemTypeZ, title: z.string(), active: z.boolean() })),
  updatedAt: z.string(),
});
export const AdminBusinessModerateZ = z.object({
  status: BusinessModerationStatusZ,
  note: z.string().trim().min(3).max(300),
});
export const AdminUserZ = z.object({
  id: z.string(),
  /** Full E.164 number, visible to ADMIN-role staff only (null for SUPPORT, and for Google-only accounts). */
  phone: z.string().nullable(),
  phoneMasked: z.string(),
  email: z.string().nullable(),
  authProvider: z.string(),
  displayName: z.string(), region: RegionZ, onboarded: z.boolean(), suspended: z.boolean(), calls: z.number(),
  planId: PlanIdZ, billingCycle: BillingCycleZ, topUpMinutes: z.number().int(), planUpdatedAt: z.string(),
  /** Callmate number that answers this user's incoming calls, null until one is given to them. */
  screeningNumber: z.string().nullable(),
  screeningAgentId: z.string().nullable(),
  createdAt: z.string(), lastActiveAt: z.string().nullable(),
});
/** Manual plan override from the admin console (no payment involved) — always audited with a reason. */
export const AdminPlanUpdateZ = z.object({
  planId: PlanIdZ,
  billingCycle: BillingCycleZ.default('monthly'),
  /** Replaces the user's never-expiring booster balance when given. */
  topUpMinutes: z.number().int().min(0).max(100_000).optional(),
  reason: z.string().trim().min(3).max(300),
});
export type AdminPlanUpdate = z.infer<typeof AdminPlanUpdateZ>;
/** Hands a Callmate number (and optionally an agent of the user's own) to a user, or takes it back. */
export const AdminScreeningNumberZ = z.object({
  number: PhoneZ.nullable(),
  agentId: z.string().trim().max(100).nullable().default(null),
  reason: z.string().trim().min(3).max(300),
});
export type AdminScreeningNumber = z.infer<typeof AdminScreeningNumberZ>;
export const AdminCallZ = z.object({ id: z.string(), userId: z.string(), userName: z.string(), kind: CallKindZ, numberMasked: z.string(), language: LangIdZ, startedAt: z.string(), durationSec: z.number(), feedback: z.enum(['up', 'down']).nullable(), hasTranscript: z.boolean(), hasAudio: z.boolean() });
export const TranscriptAccessZ = z.object({ reason: z.string().trim().min(10).max(300) });
export const SpamNumberZ = z.object({ id: z.string(), number: z.string(), category: SpamCategoryZ, label: z.string(), reports: z.number(), status: z.enum(['ACTIVE', 'DISPUTED', 'CLEARED']), updatedAt: z.string() });
export const SpamNumberUpsertZ = z.object({ number: PhoneZ, category: SpamCategoryZ, label: z.string().max(80), status: z.enum(['ACTIVE', 'DISPUTED', 'CLEARED']).default('ACTIVE') });
export const SpamReportAdminZ = z.object({ id: z.string(), number: z.string(), category: SpamCategoryZ, note: z.string().nullable(), userId: z.string(), status: z.enum(['PENDING', 'APPROVED', 'REJECTED']), createdAt: z.string() });
export const ReportModerateZ = z.object({ status: z.enum(['APPROVED', 'REJECTED']) });
export const TemplateZ = z.object({ id: z.string(), language: LangIdZ, region: RegionZ, disclosure: z.string(), recordingNotice: z.string(), translation: z.string().nullable(), version: z.number(), updatedAt: z.string(), updatedBy: z.string().nullable() });
/** Disclosure templates MUST contain {user} and the word "AI"; the API rejects edits that drop them. */
export const TemplateUpdateZ = z.object({ disclosure: z.string().min(10).max(300), recordingNotice: z.string().min(5).max(200), translation: z.string().max(300).nullable().optional() });
export const VoiceConfigZ = z.object({ id: VoiceIdZ, name: z.string(), desc: z.string(), enabled: z.boolean(), languages: z.array(LangIdZ) });
export const LanguageConfigZ = z.object({ id: LangIdZ, native: z.string(), name: z.string(), enabled: z.boolean(), outboundEnabled: z.boolean() });
export const AuditEntryZ = z.object({ id: z.string(), actorType: z.enum(['admin', 'user', 'system']), actorId: z.string().nullable(), actorLabel: z.string(), action: z.string(), targetType: z.string().nullable(), targetId: z.string().nullable(), reason: z.string().nullable(), meta: z.record(z.string(), z.unknown()).nullable(), createdAt: z.string() });
export const PageZ = <T extends z.ZodTypeAny>(item: T) => z.object({ items: z.array(item), total: z.number(), nextCursor: z.string().nullable() });
