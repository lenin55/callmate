/** Languages, voices and the locked call-opening lines. Sample copy is from prototype/index.html. */

export const LANG_IDS = ['en', 'ta', 'hi', 'te', 'ml', 'kn', 'bn', 'mr'] as const;
export type LangId = (typeof LANG_IDS)[number];

export interface LanguageInfo { id: LangId; native: string; name: string }
export const LANGUAGES: LanguageInfo[] = [
  { id: 'en', native: 'English', name: 'English' },
  { id: 'ta', native: 'தமிழ்', name: 'Tamil' },
  { id: 'hi', native: 'हिन्दी', name: 'Hindi' },
  { id: 'te', native: 'తెలుగు', name: 'Telugu' },
  { id: 'ml', native: 'മലയാളം', name: 'Malayalam' },
  { id: 'kn', native: 'ಕನ್ನಡ', name: 'Kannada' },
  { id: 'bn', native: 'বাংলা', name: 'Bengali' },
  { id: 'mr', native: 'मराठी', name: 'Marathi' },
];
export const LANG: Record<LangId, LanguageInfo> = Object.fromEntries(LANGUAGES.map(l => [l.id, l])) as Record<LangId, LanguageInfo>;

/** Welcome screen greeting cycle. */
export const GREETINGS = ['வணக்கம்', 'नमस्ते', 'నమస్కారం', 'നമസ്കാരം', 'ನಮಸ್ಕಾರ', 'নমস্কার', 'Hello'];

export const VOICE_IDS = ['diya', 'arjun', 'rhea', 'kabir', 'ananya', 'dev', 'tara', 'aditya'] as const;
export type VoiceId = (typeof VOICE_IDS)[number];
export type VoicePlanTier = 'starter' | 'individual' | 'pro' | 'business';
export interface VoiceInfo {
  id: VoiceId;
  name: string;
  desc: string;
  gender: 'female' | 'male';
  minPlan: VoicePlanTier;
  sarvamSpeaker: string;
}
export const VOICES: VoiceInfo[] = [
  { id: 'diya', name: 'Diya', desc: 'Warm · natural pace', gender: 'female', minPlan: 'starter', sarvamSpeaker: 'priya' },
  { id: 'arjun', name: 'Arjun', desc: 'Calm · steady', gender: 'male', minPlan: 'starter', sarvamSpeaker: 'rohan' },
  { id: 'rhea', name: 'Rhea', desc: 'Bright · quick', gender: 'female', minPlan: 'starter', sarvamSpeaker: 'shruti' },
  { id: 'kabir', name: 'Kabir', desc: 'Crisp · friendly', gender: 'male', minPlan: 'starter', sarvamSpeaker: 'kabir' },
  { id: 'ananya', name: 'Ananya', desc: 'Polished · executive', gender: 'female', minPlan: 'individual', sarvamSpeaker: 'ishita' },
  { id: 'dev', name: 'Dev', desc: 'Deep · composed', gender: 'male', minPlan: 'individual', sarvamSpeaker: 'dev' },
  { id: 'tara', name: 'Tara', desc: 'Energetic · upbeat', gender: 'female', minPlan: 'pro', sarvamSpeaker: 'tanya' },
  { id: 'aditya', name: 'Aditya', desc: 'Rich · formal', gender: 'male', minPlan: 'pro', sarvamSpeaker: 'aditya' },
];
const PLAN_TIER_RANK: Record<VoicePlanTier, number> = { starter: 0, individual: 1, pro: 2, business: 3 };
const LEGACY_VOICE_ALIAS: Record<string, VoiceId> = { kavya: 'diya', meera: 'rhea' };
export const normalizeVoiceId = (id?: string | null): VoiceId => {
  if (!id) return 'diya';
  const k = id.toLowerCase();
  if (k in LEGACY_VOICE_ALIAS) return LEGACY_VOICE_ALIAS[k];
  return (VOICE_IDS as readonly string[]).includes(k) ? (k as VoiceId) : 'diya';
};
export const voiceInfo = (id?: string | null): VoiceInfo => {
  const norm = normalizeVoiceId(id);
  return VOICES.find(v => v.id === norm) ?? VOICES[0];
};
export const voiceName = (id: string) => voiceInfo(id).name;
/** Display & intro name spoken on calls: user's custom assistant name (e.g. "Jessi") or the voice's default name. */
export const assistantNameOf = (settings?: { voice?: string | null; assistantName?: string | null } | null) => {
  const custom = settings?.assistantName?.trim();
  return custom ? custom : voiceName(settings?.voice ?? 'diya');
};
export const canUseVoice = (planId: VoicePlanTier, voiceId: VoiceId | string): boolean =>
  PLAN_TIER_RANK[planId] >= PLAN_TIER_RANK[voiceInfo(voiceId).minPlan];

export const TONE_IDS = ['family', 'friend', 'work', 'business'] as const;
export type ToneId = (typeof TONE_IDS)[number];

export const CONTACT_CATEGORIES = ['CLIENT', 'LEAD', 'VENDOR', 'VIP', 'TEAM', 'PERSONAL'] as const;
export type ContactCategory = (typeof CONTACT_CATEGORIES)[number];
export const CONTACT_CATEGORY_INFO: Record<ContactCategory, { label: string }> = {
  CLIENT: { label: 'Client' },
  LEAD: { label: 'Lead' },
  VENDOR: { label: 'Vendor' },
  VIP: { label: 'VIP' },
  TEAM: { label: 'Team' },
  PERSONAL: { label: 'Personal' },
};

export const CONTACT_TONES = ['CASUAL', 'WARM', 'PROFESSIONAL'] as const;
export type ContactTone = (typeof CONTACT_TONES)[number];
export const CONTACT_TONE_INFO: Record<ContactTone, { label: string }> = {
  CASUAL: { label: 'Casual' },
  WARM: { label: 'Warm' },
  PROFESSIONAL: { label: 'Professional' },
};

export const CALLBACK_MODES = ['REMIND', 'AUTO_PRECONFIRMED'] as const;
export type CallbackMode = (typeof CALLBACK_MODES)[number];

export const CALLBACK_STATUSES = ['SUGGESTED', 'SCHEDULED', 'DIALLING', 'COMPLETED', 'CANCELLED', 'MISSED'] as const;
export type CallbackStatus = (typeof CALLBACK_STATUSES)[number];

export const MEMORY_SOURCES = ['USER', 'AI_SUGGESTED'] as const;
export type MemorySource = (typeof MEMORY_SOURCES)[number];

export const MEMORY_STATUSES = ['SAVED', 'SUGGESTED', 'DISMISSED'] as const;
export type MemoryStatus = (typeof MEMORY_STATUSES)[number];

export const FEED_ITEM_TYPES = ['SERVICE', 'FAQ', 'POLICY', 'OFFER', 'HOURS', 'LOCATION'] as const;
export type FeedItemType = (typeof FEED_ITEM_TYPES)[number];
export const FEED_ITEM_TYPE_INFO: Record<FeedItemType, { label: string }> = {
  SERVICE: { label: 'Service' },
  FAQ: { label: 'FAQ' },
  POLICY: { label: 'Policy' },
  OFFER: { label: 'Offer' },
  HOURS: { label: 'Hours' },
  LOCATION: { label: 'Location' },
};

export const BUSINESS_MODERATION_STATUSES = ['APPROVED', 'FLAGGED', 'DISABLED'] as const;
export type BusinessModerationStatus = (typeof BUSINESS_MODERATION_STATUSES)[number];

export const AVAILABILITY_MODES = ['AVAILABLE', 'IN_MEETING', 'DRIVING', 'DEEP_WORK', 'WITH_CLIENT', 'AFTER_HOURS'] as const;
export type AvailabilityMode = (typeof AVAILABILITY_MODES)[number];
export interface AvailabilityInfo {
  id: AvailabilityMode;
  label: string;
  shortLabel: string;
  screeningHint: string;
  defaultMinutes: number | null;
}
export const AVAILABILITY_INFO: Record<AvailabilityMode, AvailabilityInfo> = {
  AVAILABLE: { id: 'AVAILABLE', label: 'Available', shortLabel: 'Available', screeningHint: 'available to take calls', defaultMinutes: null },
  IN_MEETING: { id: 'IN_MEETING', label: 'In a meeting', shortLabel: 'Meeting', screeningHint: 'currently in a meeting', defaultMinutes: 45 },
  DRIVING: { id: 'DRIVING', label: 'Driving', shortLabel: 'Driving', screeningHint: 'driving right now', defaultMinutes: 30 },
  DEEP_WORK: { id: 'DEEP_WORK', label: 'Deep work', shortLabel: 'Deep work', screeningHint: 'in deep work mode', defaultMinutes: 90 },
  WITH_CLIENT: { id: 'WITH_CLIENT', label: 'With a client', shortLabel: 'With client', screeningHint: 'currently with a client', defaultMinutes: 60 },
  AFTER_HOURS: { id: 'AFTER_HOURS', label: 'After hours', shortLabel: 'After hours', screeningHint: 'away after working hours', defaultMinutes: 720 },
};

/** Derive the conversation & voice tone from a contact's name, tag, category and explicit tone. */
export function toneForContact(name?: string | null, tag?: string | null, opts?: { category?: ContactCategory | null; tone?: ContactTone | null }): ToneId {
  const hay = `${tag ?? ''} ${name ?? ''}`.trim();
  if (opts?.category === 'PERSONAL' && /\b(family|amma|appa|mom|dad|mother|father|sister|brother|sis|anna|akka|thambi|wife|husband|home|uncle|aunt)\b/i.test(hay)) return 'family';
  if (opts?.category === 'CLIENT' || opts?.category === 'TEAM') return opts.tone === 'CASUAL' ? 'friend' : 'work';
  if (opts?.category === 'VENDOR' || opts?.category === 'LEAD') return 'business';
  if (opts?.tone === 'CASUAL') return 'friend';
  if (opts?.tone === 'PROFESSIONAL') return 'work';
  if (!hay) return 'business';
  if (/\b(family|amma|appa|mom|dad|mother|father|sister|brother|sis|anna|akka|thambi|wife|husband|home|uncle|aunt)\b/i.test(hay)) return 'family';
  if (/\b(friend|friends|buddy|machan|da|college|school|mate|squad|roommate)\b/i.test(hay)) return 'friend';
  if (/\b(work|office|colleague|manager|boss|team|hr|client)\b/i.test(hay)) return 'work';
  return 'business';
}

/** Regions whose consent rules we model. Phase 1 ships India only. */
export const REGIONS = ['IN'] as const;
export type Region = (typeof REGIONS)[number];

/**
 * Default call-opening templates per language. `{assistant}` = voice name, `{user}` = the
 * user reference in that language (see `userRef`). The disclosure and the recording notice are
 * separate so admins can edit each per language and region, but both are ALWAYS said first.
 * Worded the way people talk on the phone, not textbook language: the voice reads this text exactly.
 */
export interface OpeningTemplate { disclosure: string; recordingNotice: string; translation?: string }
export const DEFAULT_OPENINGS: Record<LangId, OpeningTemplate> = {
  en: { disclosure: "Hi, I'm {assistant}, {user} AI assistant from Callmate.", recordingNotice: 'This call may be recorded.' },
  ta: { disclosure: 'வணக்கம்ங்க, நான் {user} AI அசிஸ்டன்ட், Callmate-ல இருந்து பேசுறேன்.', recordingNotice: 'இந்த கால் ரெக்கார்ட் ஆகலாம்ங்க.', translation: "Hello, I'm {userName}'s AI assistant, calling from Callmate. This call may be recorded." },
  hi: { disclosure: 'नमस्ते जी, मैं {user} AI असिस्टेंट हूँ, Callmate से।', recordingNotice: 'वैसे, ये कॉल रिकॉर्ड हो सकती है।', translation: "Hello, I'm {userName}'s AI assistant, calling from Callmate. This call may be recorded." },
  te: { disclosure: 'హలో అండి, నేను {user} AI అసిస్టెంట్‌ని, Callmate నుంచి మాట్లాడుతున్నా.', recordingNotice: 'ఈ కాల్ రికార్డ్ అవ్వొచ్చండి.', translation: "Hello, I'm {userName}'s AI assistant, calling from Callmate. This call may be recorded." },
  ml: { disclosure: 'ഹലോ, ഞാൻ {user} AI അസിസ്റ്റന്റാണ്, Callmate-ൽ നിന്നാ സംസാരിക്കുന്നേ.', recordingNotice: 'ഈ കോൾ റെക്കോർഡ് ചെയ്തേക്കാം കേട്ടോ.', translation: "Hello, I'm {userName}'s AI assistant, calling from Callmate. This call may be recorded." },
  kn: { disclosure: 'ಹಲೋ, ನಾನು {user} AI ಅಸಿಸ್ಟೆಂಟ್, Callmate ಇಂದ ಮಾತಾಡ್ತಿದ್ದೀನಿ.', recordingNotice: 'ಈ ಕಾಲ್ ರೆಕಾರ್ಡ್ ಆಗ್ಬಹುದು.', translation: "Hello, I'm {userName}'s AI assistant, calling from Callmate. This call may be recorded." },
  bn: { disclosure: 'হ্যালো, আমি {user} AI অ্যাসিস্ট্যান্ট, Callmate থেকে বলছি।', recordingNotice: 'এই কলটা রেকর্ড হতে পারে কিন্তু।', translation: "Hello, I'm {userName}'s AI assistant, calling from Callmate. This call may be recorded." },
  mr: { disclosure: 'हॅलो, मी {user} AI असिस्टंट आहे, Callmate मधून.', recordingNotice: 'हा कॉल रेकॉर्ड होऊ शकतो हं.', translation: "Hello, I'm {userName}'s AI assistant, calling from Callmate. This call may be recorded." },
};

/** Formal Tamil possessive suffix. Stored `nativeRefs.ta` values end with it; calls say the spoken form. */
export const TA_FORMAL_POSSESSIVE = ' அவர்களின்';

/** Spoken Tamil "Lenin's" (-ஓட): "லெனின்" → "லெனினோட", "ஆஷா" → "ஆஷாவோட", "மணி" → "மணியோட", "Lenin" → "Lenin-ஓட". */
export function tamilPossessive(name: string): string {
  if (!/[\u0B80-\u0BFF]$/.test(name)) return `${name}-ஓட`;
  if (name.endsWith('்')) return `${name.slice(0, -1)}ோட`;
  return /[ிீெேை]$/.test(name) ? `${name}யோட` : `${name}வோட`;
}

/** Possessive "Lenin's" in each language, used when the user has no native-script name set. */
const POSSESSIVE: Record<LangId, (n: string) => string> = {
  en: n => `${n}'s`, ta: tamilPossessive, hi: n => `${n} का`, te: n => `${n} గారి`,
  ml: n => `${n}-ന്റെ`, kn: n => `${n} ಅವ್ರ`, bn: n => `${n}-এর`, mr: n => `${n}चा`,
};

/**
 * How the assistant refers to the user in a language. `nativeRefs[lang]` (e.g. ta: 'லெனின் அவர்களின்')
 * wins when set, so a Tamil call says the name in Tamil script. A formal Tamil reference is spoken
 * casually ('லெனினோட').
 */
export function userRef(lang: LangId, displayName: string, nativeRefs?: Partial<Record<LangId, string>> | null): string {
  const ref = nativeRefs?.[lang];
  if (!ref) return POSSESSIVE[lang](displayName);
  return lang === 'ta' && ref.endsWith(TA_FORMAL_POSSESSIVE) ? tamilPossessive(ref.slice(0, -TA_FORMAL_POSSESSIVE.length)) : ref;
}

export interface RenderedOpening { text: string; tr?: string }

/** Render the locked opening line. Used by the API (authoritative) and by the app for previews. */
export function renderOpening(opts: {
  lang: LangId; assistant: string; displayName: string;
  nativeRefs?: Partial<Record<LangId, string>> | null; template?: OpeningTemplate;
}): RenderedOpening {
  const t = opts.template ?? DEFAULT_OPENINGS[opts.lang];
  const fill = (s: string) => s
    .replace(/\{assistant\}/g, opts.assistant)
    .replace(/\{user\}/g, userRef(opts.lang, opts.displayName, opts.nativeRefs))
    .replace(/\{userName\}/g, opts.displayName);
  const text = `${fill(t.disclosure)} ${fill(t.recordingNotice)}`.trim();
  return t.translation ? { text, tr: fill(t.translation) } : { text };
}

/**
 * Contacts the demo seed creates. Matched on name and number together, so clearing demo contacts can't
 * remove a real person who has the same number. `SEEDED_DEMO_LEGACY_PHONES` come from earlier seeds.
 */
export const SEEDED_DEMO_CONTACTS: readonly { name: string; phone: string }[] = [
  { name: 'Ganesh Medicals', phone: '+914424913307' },
  { name: 'Spice Route Kitchen', phone: '+914442107781' },
  { name: 'Amma', phone: '+919840011223' },
  { name: 'Priya Raman', phone: '+919962045871' },
  { name: "Dr. Meena's Clinic", phone: '+914426261190' },
  { name: 'Karthik (Plumber)', phone: '+919789033014' },
  { name: 'Rohan Mehta', phone: '+919820445511' },
  { name: 'Neha Kapoor', phone: '+919811223344' },
  { name: 'Aarav Textiles', phone: '+919840778899' },
];
export const SEEDED_DEMO_LEGACY_PHONES = [
  '+914426214400', '+914428152300', '+919840122334', '+919820144210', '+919811223344', '+919845077889', '+919840955112',
];
export const isDemoContact = (c: { name: string; phone: string }): boolean =>
  SEEDED_DEMO_LEGACY_PHONES.includes(c.phone) || SEEDED_DEMO_CONTACTS.some(d => d.phone === c.phone && d.name === c.name);

/** Numbers Callmate will never dial (India emergency + short codes). */
export const BLOCKED_DIAL_PREFIXES = ['100', '101', '102', '108', '112', '1091', '1098', '+91100', '+91101', '+91102', '+91108', '+91112'];

/** Outbound safety limits. */
export const LIMITS = { outboundPerDay: 20, minHoldMs: 1000, goalMaxLength: 600 } as const;

/** Mock OTP code accepted in development. Never valid in production. */
export const DEV_OTP_CODE = '123456';

/* ---------------- Upgrade plans catalog ---------------- */
export const PLAN_IDS = ['starter', 'individual', 'pro', 'business'] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export const BILLING_CYCLES = ['monthly', 'annual'] as const;
export type BillingCycle = (typeof BILLING_CYCLES)[number];

export const TOPUP_IDS = ['pack_50', 'pack_150'] as const;
export type TopUpId = (typeof TOPUP_IDS)[number];

export interface PlanDefinition {
  id: PlanId;
  name: string;
  badge: string;
  tagline: string;
  monthlyInr: number;
  annualInr: number;
  /** Monthly equivalent when billed annually. */
  annualMonthlyEqInr: number;
  /** Combined AI talk time pool per month (billed per second). */
  aiMinutesPerMonth: number;
  /** Screened incoming call allowance label (~25s avg per screened call). */
  screenedCallsLabel: string;
  /** Outbound AI errand call allowance label (~45-60s avg per call). */
  outboundCallsLabel: string;
  /** Total estimated real calls per month at typical call durations. */
  totalCallsEstimate: string;
  outboundPerDayLimit: number;
  maxRetentionDays: 7 | 30 | 90;
  recommended?: boolean;
  golden?: boolean;
  highlights: string[];
}

export const PLANS: PlanDefinition[] = [
  {
    id: 'starter',
    name: 'Starter',
    badge: 'Free',
    tagline: 'Try AI call screening & quick personal errands',
    monthlyInr: 0,
    annualInr: 0,
    annualMonthlyEqInr: 0,
    aiMinutesPerMonth: 15,
    screenedCallsLabel: 'Up to 25 screened calls / mo',
    outboundCallsLabel: '5 outbound AI calls / mo',
    totalCallsEstimate: '~30 calls / mo',
    outboundPerDayLimit: 2,
    maxRetentionDays: 7,
    highlights: [
      '15 AI talk-time minutes / mo (billed per second)',
      'Up to 25 incoming calls screened & 5 outbound errands',
      'Unlimited silent Spam Shield & caller ID',
      '2 Indian languages · 4 voices (2 female, 2 male) + custom name',
      'Live transcript & 7-day call summary history',
    ],
  },
  {
    id: 'individual',
    name: 'Individual',
    badge: 'Plus',
    tagline: 'Everyday personal assistant for deliveries, bookings & chores',
    monthlyInr: 199,
    annualInr: 1999,
    annualMonthlyEqInr: 166,
    aiMinutesPerMonth: 100,
    screenedCallsLabel: 'Up to 150 screened calls / mo',
    outboundCallsLabel: '45 outbound AI calls / mo',
    totalCallsEstimate: '~150–200 calls / mo',
    outboundPerDayLimit: 10,
    maxRetentionDays: 30,
    highlights: [
      '100 AI talk-time minutes / mo (~150–200 real calls)',
      'Up to 150 screened incoming calls + 45 outbound calls / mo',
      'All 8 Indian languages · 6 voices (3 female, 3 male) + custom name',
      'Mid-call live instructions to your assistant',
      '30-day transcript history + 7-day call audio playback',
    ],
  },
  {
    id: 'pro',
    name: 'Pro Gold',
    badge: 'Most Popular',
    tagline: 'Zero-interruption power user with live listen & instant takeover',
    monthlyInr: 499,
    annualInr: 4999,
    annualMonthlyEqInr: 416,
    aiMinutesPerMonth: 300,
    screenedCallsLabel: 'Unlimited incoming screening',
    outboundCallsLabel: '150 outbound AI calls / mo',
    totalCallsEstimate: '~450–600 calls / mo',
    outboundPerDayLimit: 20,
    maxRetentionDays: 90,
    recommended: true,
    golden: true,
    highlights: [
      '300 AI talk-time minutes / mo (~450–600 real calls)',
      'Unlimited incoming call screening + 150 outbound calls / mo',
      'All 8 studio voices (4 female, 4 male) + custom persona',
      'Relationship tone prosody (Family, Friend, Work, Business)',
      'Smart auto-retry on busy numbers & 90-day transcript archive',
    ],
  },
  {
    id: 'business',
    name: 'Business',
    badge: 'Teams & Shops',
    tagline: '24/7 AI receptionist & customer coordinator for clinics, shops & teams',
    monthlyInr: 1499,
    annualInr: 14999,
    annualMonthlyEqInr: 1249,
    aiMinutesPerMonth: 1000,
    screenedCallsLabel: 'Unlimited AI receptionist',
    outboundCallsLabel: '450 service & reminder calls / mo',
    totalCallsEstimate: '~1,500+ calls / mo',
    outboundPerDayLimit: 50,
    maxRetentionDays: 90,
    golden: true,
    highlights: [
      '1,000 AI talk-time minutes / mo (~1,500+ customer calls)',
      'All 8 studio voices (male & female) + Callmate Business Brief',
      'Appointment, delivery & order confirmation calls (with consent)',
      'Up to 3 team seats with live call monitor & instant takeover',
      '90-day compliance archive, WhatsApp summary & webhook export',
    ],
  },
];

export const PLAN_BY_ID: Record<PlanId, PlanDefinition> = Object.fromEntries(
  PLANS.map(p => [p.id, p]),
) as Record<PlanId, PlanDefinition>;

export interface TopUpPack {
  id: TopUpId;
  name: string;
  minutes: number;
  callsEstimate: string;
  priceInr: number;
  badge?: string;
}

export const TOPUP_PACKS: TopUpPack[] = [
  {
    id: 'pack_50',
    name: '+50 AI Minutes Booster',
    minutes: 50,
    callsEstimate: '~75–90 extra calls',
    priceInr: 179,
    badge: 'Never expires',
  },
  {
    id: 'pack_150',
    name: '+150 AI Minutes Booster',
    minutes: 150,
    callsEstimate: '~225–270 extra calls',
    priceInr: 449,
    badge: 'Best value · Save 16%',
  },
];

export const TOPUP_BY_ID: Record<TopUpId, TopUpPack> = Object.fromEntries(
  TOPUP_PACKS.map(t => [t.id, t]),
) as Record<TopUpId, TopUpPack>;
