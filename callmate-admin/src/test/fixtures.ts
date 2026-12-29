/** Typed mock responses, validated against the shared contract so tests fail if the fixtures drift from it. */
import {
  AdminBusinessProfileZ, AdminCallbackZ, AdminCallZ, AdminMetricsZ, AdminZ, PlaybookZ, TemplateZ, TranscriptResZ,
} from '@callmate/shared';
import type { AdminBusinessProfile, AdminCall, AdminCallback, AdminMetrics, Playbook, Template, Transcript } from '../lib/api';

export const admin = AdminZ.parse({ id: 'adm_1', email: 'admin@callmate.local', name: 'Ops Admin', role: 'ADMIN' });

export const call: AdminCall = AdminCallZ.parse({
  id: 'call_1', userId: 'usr_1', userName: 'Lenin', kind: 'in', numberMasked: '+91 ••••• ••871', language: 'ta',
  startedAt: '2026-11-24T05:35:00.000Z', durationSec: 74, feedback: 'up', hasTranscript: true, hasAudio: false,
});

export const transcript: Transcript = TranscriptResZ.parse({
  language: 'ta', translated: true,
  lines: [
    { who: 'cm', name: 'Kavya', text: 'வணக்கம், நான் லெனின் அவர்களின் AI உதவியாளர்.', tr: "Hello, I'm Lenin's AI assistant." },
    { who: 'them', name: 'Ravi', text: 'நான் SwiftDrop கூரியரிலிருந்து பேசுகிறேன்.', tr: "I'm calling from SwiftDrop Courier." },
  ],
});

export const metrics: AdminMetrics = AdminMetricsZ.parse({
  users: { total: 1240, onboarded: 1012, activeToday: 318, new7d: 87 },
  calls: { today: 942, out: 211, in: 503, spam: 228, avgDurationSec: 71 },
  tasks: { confirmed: 220, completed: 198, cancelled: 9, successRate: 0.9 },
  spam: { numbers: 5120, pendingReports: 14, blocks: 2210 },
  daily: Array.from({ length: 14 }, (_, i) => ({ date: `2026-11-${String(11 + i).padStart(2, '0')}`, out: 10 + i, in: 20 + i, spam: i % 3 === 0 ? 0 : 5 })),
  languages: [{ language: 'ta', calls: 400 }, { language: 'en', calls: 300 }, { language: 'hi', calls: 242 }],
  availability: [
    { mode: 'AVAILABLE', count: 810 },
    { mode: 'IN_MEETING', count: 142 },
    { mode: 'DEEP_WORK', count: 60 },
  ],
  solopreneur: {
    totalContacts: 3420,
    vipContacts: 418,
    contactsByCategory: { CLIENT: 920, LEAD: 640, VENDOR: 480, VIP: 220, TEAM: 310, PERSONAL: 850 },
    memoriesSaved: 1840,
    memoriesSuggested: 295,
    memoriesDismissed: 112,
    callbacksTotal: 615,
    callbacksSuggested: 84,
    callbacksScheduled: 192,
    callbacksCompleted: 310,
    callbacksMissed: 29,
    businessProfilesActive: 284,
    businessProfilesFlagged: 3,
    playbooksActive: 5,
  },
});

export const adminCallback: AdminCallback = AdminCallbackZ.parse({
  id: 'cb_1',
  userId: 'usr_1',
  userName: 'Lenin',
  userPhoneMasked: '+91 ••••• ••210',
  targetName: 'Rohan Mehta',
  targetPhoneMasked: '+91 ••••• ••210',
  reason: 'Confirm kitchen tile sample delivery at 5 PM',
  scheduledFor: '2026-11-29T11:30:00.000Z',
  mode: 'AUTO_PRECONFIRMED',
  status: 'SCHEDULED',
  language: 'en',
  confirmedAt: '2026-11-29T08:15:00.000Z',
  createdAt: '2026-11-29T08:00:00.000Z',
});

export const adminBusinessProfile: AdminBusinessProfile = AdminBusinessProfileZ.parse({
  userId: 'usr_1',
  userName: 'Lenin',
  userPhoneMasked: '+91 ••••• ••210',
  businessName: 'Studio Nine Design',
  category: 'Interior Architecture',
  city: 'Bengaluru',
  workingHours: '10 AM - 7 PM (Mon-Sat)',
  enabled: true,
  moderationStatus: 'APPROVED',
  moderationNote: null,
  moderatedAt: null,
  feedCount: 4,
  feedPreview: [
    { type: 'SERVICE', title: 'Residential Turnkey Design', active: true },
    { type: 'HOURS', title: 'Site Visit Hours', active: true },
  ],
  updatedAt: '2026-11-29T08:00:00.000Z',
});

export const playbook: Playbook = PlaybookZ.parse({
  id: 'pb_1',
  slug: 'payment-follow-up',
  title: 'Payment Follow-Up',
  category: 'Finance',
  description: 'Politely check invoice settlement dates with clients.',
  goalTemplate: 'Politely ask about pending invoice settlement date and confirm receipt details',
  defaultPlan: ['Ask politely for payment timeline', 'Confirm receipt email'],
  suggestedCategory: 'CLIENT',
  defaultLanguage: 'auto',
  badge: 'Popular',
  active: true,
  sortOrder: 1,
  usageCount: 42,
  createdAt: '2026-11-29T08:00:00.000Z',
  updatedAt: '2026-11-29T08:00:00.000Z',
});

export const taTemplate: Template = TemplateZ.parse({
  id: 'tpl_ta_IN', language: 'ta', region: 'IN',
  disclosure: 'வணக்கம்ங்க, நான் {user} AI அசிஸ்டன்ட், Callmate-ல இருந்து பேசுறேன்.',
  recordingNotice: 'இந்த கால் ரெக்கார்ட் ஆகலாம்ங்க.',
  translation: "Hello, I'm {userName}'s AI assistant, calling from Callmate. This call may be recorded.",
  version: 3, updatedAt: '2026-11-20T10:00:00.000Z', updatedBy: 'admin@callmate.local',
});
