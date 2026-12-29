/**
 * Demo data copied from prototype/index.html (CONTACTS, APP.calls, the spam shield), enriched with
 * realistic Indian solopreneur leads, contact memories, callbacks, Callmate Brief, availability, and playbooks.
 */
import type {
  AvailabilityMode, BusinessModerationStatus, ContactCategory, ContactTone, FeedItemType, LangId,
} from '@callmate/shared';

export const DEMO_USER = {
  phone: '+919000000421',
  email: 'demo@example.com',
  displayName: 'Lenin',
  nativeRefs: { ta: 'லெனின் அவர்களின்', hi: 'लेनिन का', te: 'లెనిన్ గారి', ml: 'ലെനിന്റെ', kn: 'ಲೆನಿನ್ ಅವರ', bn: 'লেনিনের', mr: 'लेनिनचा' },
};

export const DEMO_SETTINGS = {
  languages: ['en', 'ta'], defaultLanguage: 'ta', voice: 'arjun', assistantName: null as string | null, screeningEnabled: true,
  quietEnabled: true, quietStart: '22:00', quietEnd: '07:00',
  ruleUnknown: 'answer', ruleContacts: 'ring', ruleSpam: 'block',
  listenLive: true, handover: true, keepAudio: true, retentionDays: 30,
  permScreen: true, permContacts: true, permMic: true, permNotif: true,
  availabilityMode: 'AVAILABLE' as AvailabilityMode,
  availabilityUntil: null as Date | null,
  availabilityNote: null as string | null,
};

export interface DemoContactSeed {
  name: string;
  phone: string;
  language: LangId;
  hue: number;
  initials: string;
  tag: string;
  category: ContactCategory;
  tone: ContactTone;
  vipBypass: boolean;
}

export const DEMO_CONTACTS = {
  ganesh: { name: 'Ganesh Medicals', phone: '+914424913307', language: 'ta', hue: 28, initials: 'GM', tag: 'Pharmacy · Anna Nagar', category: 'VENDOR', tone: 'WARM', vipBypass: false },
  spice: { name: 'Spice Route Kitchen', phone: '+914442107781', language: 'en', hue: 8, initials: 'SR', tag: 'Restaurant', category: 'PERSONAL', tone: 'WARM', vipBypass: false },
  amma: { name: 'Amma', phone: '+919840011223', language: 'ta', hue: 160, initials: 'A', tag: 'Family', category: 'VIP', tone: 'WARM', vipBypass: true },
  priya: { name: 'Priya Raman', phone: '+919962045871', language: 'en', hue: 200, initials: 'PR', tag: 'Product Lead', category: 'TEAM', tone: 'PROFESSIONAL', vipBypass: true },
  meena: { name: "Dr. Meena's Clinic", phone: '+914426261190', language: 'en', hue: 340, initials: 'DM', tag: 'Clinic', category: 'PERSONAL', tone: 'PROFESSIONAL', vipBypass: false },
  karthik: { name: 'Karthik (Plumber)', phone: '+919789033014', language: 'ta', hue: 90, initials: 'K', tag: 'Services', category: 'VENDOR', tone: 'CASUAL', vipBypass: false },
  rohan: { name: 'Rohan Mehta', phone: '+919820445511', language: 'hi', hue: 225, initials: 'RM', tag: 'D2C Lead · Mumbai', category: 'LEAD', tone: 'WARM', vipBypass: false },
  neha: { name: 'Neha Kapoor', phone: '+919811223344', language: 'en', hue: 310, initials: 'NK', tag: 'Retainer Client', category: 'CLIENT', tone: 'PROFESSIONAL', vipBypass: true },
  aarav: { name: 'Aarav Textiles', phone: '+919840778899', language: 'ta', hue: 42, initials: 'AT', tag: 'Supplier · Tiruppur', category: 'VENDOR', tone: 'PROFESSIONAL', vipBypass: false },
} as const satisfies Record<string, DemoContactSeed>;
export type DemoContactKey = keyof typeof DEMO_CONTACTS;

const TA_INTRO = 'வணக்கம்ங்க, நான் லெனினோட AI அசிஸ்டன்ட், Callmate-ல இருந்து பேசுறேன். இந்த கால் ரெக்கார்ட் ஆகலாம்ங்க.';
const TR_INTRO = "Hello, I'm Lenin's AI assistant, calling from Callmate. This call may be recorded.";

export interface DemoCall {
  key: string;
  kind: 'out' | 'in' | 'spam';
  name: string;
  number: string;
  numberDisplay: string;
  contact?: DemoContactKey;
  hue?: number;
  initials?: string;
  /** 0 = the anchor day ("Today"), 1 = yesterday, 2+ = earlier. */
  daysAgo: number;
  at: [hour: number, minute: number];
  durationSec: number;
  language: LangId;
  summary: string;
  points: [string, string][];
  followUps?: string[];
  transcript: { who: 'cm' | 'them'; text: string; tr?: string }[];
  spam?: { category: string; reports: number };
}

export const DEMO_CALLS: DemoCall[] = [
  {
    key: 'c1', kind: 'spam', name: '+91 140 6712 441', number: '+911406712441', numberDisplay: '+91 140 6712 441',
    daysAgo: 0, at: [15, 5], durationSec: 21, language: 'hi',
    summary: 'Loan telemarketer. Blocked and reported.', points: [['Category', 'Telemarketing · loans'], ['Reports', '2,341 people']],
    spam: { category: 'loans', reports: 2341 },
    transcript: [
      { who: 'cm', text: 'नमस्ते जी, मैं लेनिन का AI असिस्टेंट हूँ, Callmate से। लेनिन प्रमोशनल कॉल नहीं लेते।', tr: "Hello, this is Lenin's AI assistant from Callmate. Lenin doesn't take promotional calls." },
      { who: 'them', text: 'सर, आपके लिए प्री-अप्रूव्ड पर्सनल लोन है…', tr: 'Sir, there is a pre-approved personal loan for you…' },
      { who: 'cm', text: 'प्लीज़ ये नंबर अपनी लिस्ट से हटा दीजिए। थैंक यू।', tr: 'Please remove this number from your list. Thank you.' },
    ],
  },
  {
    key: 'c2', kind: 'in', name: 'Unknown · Chennai', number: '+919884561230', numberDisplay: '+91 98845 61230', hue: 200, initials: '?',
    daysAgo: 0, at: [13, 40], durationSec: 52, language: 'ta',
    summary: 'Real-estate agent asking about a flat you never listed. Diya said you’re not interested.',
    points: [['Caller', 'Real-estate agent'], ['Diya replied', 'Not interested']],
    followUps: ['Block this number'],
    transcript: [
      { who: 'cm', text: TA_INTRO, tr: TR_INTRO },
      { who: 'cm', text: 'யாருங்க பேசுறது, என்ன விஷயம்ங்க?', tr: "May I know who's calling and why?" },
      { who: 'them', text: 'அண்ணா நகர் ஃபிளாட் லிஸ்டிங் பத்தி கேட்கணும்.', tr: 'I wanted to ask about the Anna Nagar flat listing.' },
      { who: 'cm', text: 'லெனின் எந்த ஃபிளாட்டையும் லிஸ்ட் பண்ணலைங்க. தேங்க்ஸ்.', tr: "Lenin hasn't listed any flat. Thank you." },
    ],
  },
  {
    key: 'c3', kind: 'out', name: 'Karthik (Plumber)', number: '+919789033014', numberDisplay: '+91 97890 33014', contact: 'karthik', hue: 90, initials: 'K',
    daysAgo: 0, at: [11, 5], durationSec: 74, language: 'ta',
    summary: 'Coming Friday at 9 AM to fix the kitchen tap. Visit charge ₹300.', points: [['Visit', 'Friday, 9 AM'], ['Charge', '₹300 visit fee']],
    followUps: ['Add to calendar · Fri 9 AM'],
    transcript: [
      { who: 'cm', text: TA_INTRO, tr: TR_INTRO },
      { who: 'cm', text: 'குழாய் ரிப்பேருக்கு இந்த வாரம் எப்போ வர முடியும்?', tr: 'When can you come this week to fix the tap?' },
      { who: 'them', text: 'வெள்ளிக்கிழமை காலை 9 மணிக்கு வரேன். விசிட் சார்ஜ் 300 ரூபாய்.', tr: "I'll come Friday at 9 AM. The visit charge is ₹300." },
      { who: 'cm', text: 'ஓகேங்க, தேங்க்ஸ். நான் லெனின்கிட்ட சொல்லிடுறேன்.', tr: "Okay, thank you. I'll tell Lenin." },
    ],
  },
  {
    key: 'c4', kind: 'in', name: 'Priya Raman', number: '+919962045871', numberDisplay: '+91 99620 45871', contact: 'priya', hue: 200, initials: 'PR',
    daysAgo: 0, at: [6, 52], durationSec: 31, language: 'en',
    summary: 'Called during quiet hours. Message: tomorrow’s standup moved to 10:30.', points: [['Message', 'Standup at 10:30 AM'], ['Urgency', 'Not urgent']],
    followUps: ['Add to calendar · 10:30 AM'],
    transcript: [
      { who: 'cm', text: "Hi Priya, this is Diya, Lenin's AI assistant from Callmate. He's in quiet hours right now. Can I take a message?" },
      { who: 'them', text: 'Sure. Tell him tomorrow’s standup moved to 10:30.' },
      { who: 'cm', text: "Got it. I'll pass that on. Bye!" },
    ],
  },
  {
    key: 'c5', kind: 'spam', name: '+91 80 4718 2290', number: '+918047182290', numberDisplay: '+91 80 4718 2290',
    daysAgo: 1, at: [19, 48], durationSec: 18, language: 'en',
    summary: 'Fraud risk: caller asked for an OTP. Call ended and number blocked.', points: [['Risk', 'Asked for an OTP'], ['Action', 'Blocked and reported']],
    spam: { category: 'fraud', reports: 467 },
    transcript: [
      { who: 'cm', text: "Hi, this is Diya, Lenin's AI assistant from Callmate. May I know who's calling?" },
      { who: 'them', text: 'I’m calling from your bank. Please read me the OTP you just received.' },
      { who: 'cm', text: "I can't share codes or account details. Ending this call now." },
    ],
  },
  {
    key: 'c6', kind: 'out', name: "Dr. Meena's Clinic", number: '+914426261190', numberDisplay: '+91 44 2626 1190', contact: 'meena', hue: 340, initials: 'DM',
    daysAgo: 1, at: [16, 30], durationSec: 62, language: 'en',
    summary: 'Appointment moved to Thursday, 11 AM.', points: [['New slot', 'Thursday, 11 AM'], ['Booked under', 'Lenin']],
    followUps: ['Add to calendar · Thu 11 AM'],
    transcript: [
      { who: 'cm', text: "Hi, this is Diya, Lenin's AI assistant from Callmate. This call may be recorded. I'd like to reschedule his appointment." },
      { who: 'them', text: 'Sure, Thursday 11 AM is open.' },
      { who: 'cm', text: 'That works. Please book it under Lenin.' },
      { who: 'them', text: 'Done. See you Thursday.' },
    ],
  },
  {
    key: 'c7', kind: 'spam', name: '+91 22 6123 0098', number: '+912261230098', numberDisplay: '+91 22 6123 0098',
    daysAgo: 1, at: [11, 20], durationSec: 15, language: 'en',
    summary: 'Insurance sales call. Blocked silently.', points: [['Category', 'Insurance sales'], ['Reports', '812 people']],
    spam: { category: 'telemarketing', reports: 812 },
    transcript: [
      { who: 'cm', text: "Hi, this is Diya, Lenin's AI assistant. He doesn't take sales calls." },
      { who: 'them', text: 'Sir, one minute about a new health policy…' },
      { who: 'cm', text: 'Please remove this number from your list. Goodbye.' },
    ],
  },
  {
    key: 'c8', kind: 'in', name: 'Rohan Mehta', number: '+919820445511', numberDisplay: '+91 98204 45511', contact: 'rohan', hue: 225, initials: 'RM',
    daysAgo: 2, at: [14, 15], durationSec: 58, language: 'hi',
    summary: 'New D2C founder interested in Brand Sprint (₹35,000). Asked to call back at 5 PM after sharing portfolio on WhatsApp.',
    points: [['Package', 'Brand Sprint · ₹35,000'], ['Callback', 'Requested 5:00 PM']],
    followUps: ['Send Nila Studio portfolio on WhatsApp'],
    transcript: [
      { who: 'cm', text: 'नमस्ते जी, मैं लेनिन का AI असिस्टेंट हूँ, Callmate से। वैसे, ये कॉल रिकॉर्ड हो सकती है।', tr: "Hello, I'm Lenin's AI assistant, calling from Callmate. This call may be recorded." },
      { who: 'them', text: 'हाय, मैं मुंबई से रोहन बोल रहा हूँ। ब्रांड स्प्रिंट पैकेज के बारे में जानना था — कृपया शाम 5 बजे कॉल बैक कर दीजिए।', tr: 'Hi, this is Rohan from Mumbai. Wanted to check your Brand Sprint package — please call me back at 5 PM.' },
      { who: 'cm', text: 'हाँ बिल्कुल रोहन, ये बात लेनिन तक पहुँच जाएगी। थैंक यू!', tr: "Sure Rohan, I'll let Lenin know. Thank you!" },
    ],
  },
  {
    key: 'c9', kind: 'out', name: 'Neha Kapoor', number: '+919811223344', numberDisplay: '+91 98112 23344', contact: 'neha', hue: 310, initials: 'NK',
    daysAgo: 2, at: [11, 45], durationSec: 64, language: 'en',
    summary: 'Confirmed November retainer invoice #NC-104. Payment via UPI scheduled for Tuesday.',
    points: [['Invoice', '#NC-104 (₹28,000)'], ['Payment', 'UPI on Tuesday']],
    followUps: ['Share revised GST invoice #NC-104'],
    transcript: [
      { who: 'cm', text: "Hi, I'm Diya, Lenin's AI assistant from Callmate. This call may be recorded. Following up on invoice NC-104." },
      { who: 'them', text: 'Yes, accounts cleared it. We will send ₹28,000 via UPI on Tuesday once the GST copy is on WhatsApp.' },
      { who: 'cm', text: "Got it, thank you Neha! I'll ask Lenin to share the GST invoice right away." },
    ],
  },
];

export const DEMO_MEMORIES: {
  contact: DemoContactKey;
  fact: string;
  source: 'USER' | 'AI_SUGGESTED';
  status: 'SAVED' | 'SUGGESTED';
  sourceCallKey?: string;
}[] = [
  { contact: 'rohan', fact: 'D2C wellness founder in Bandra · prefers Hindi/English mix', source: 'USER', status: 'SAVED' },
  { contact: 'rohan', fact: 'Best time to reach: after 5:00 PM IST', source: 'USER', status: 'SAVED' },
  { contact: 'rohan', fact: 'Asked for Brand Sprint portfolio deck on WhatsApp before Friday call', source: 'AI_SUGGESTED', status: 'SUGGESTED', sourceCallKey: 'c8' },
  { contact: 'neha', fact: 'Monthly design retainer ₹28,000 · pays via UPI on the 5th', source: 'USER', status: 'SAVED' },
  { contact: 'neha', fact: 'Requires GST invoice copy on WhatsApp before NEFT/UPI release', source: 'AI_SUGGESTED', status: 'SUGGESTED', sourceCallKey: 'c9' },
  { contact: 'aarav', fact: 'MOQ 50 units · GST invoice mandatory · ships via ST Courier', source: 'USER', status: 'SAVED' },
  { contact: 'karthik', fact: 'Visit charge ₹300 · brings own brass plumbing fittings', source: 'AI_SUGGESTED', status: 'SUGGESTED', sourceCallKey: 'c3' },
  { contact: 'amma', fact: 'VIP bypass enabled · Thursday 11 AM clinic checkups', source: 'USER', status: 'SAVED' },
];

export const DEMO_BUSINESS_PROFILE = {
  businessName: 'Nila Brand & Design Studio',
  category: 'Design & Brand Consultancy',
  city: 'Chennai',
  locationNote: 'Anna Nagar West, near Tower Park · Remote across India',
  workingHours: 'Mon–Sat, 10:00 AM – 7:00 PM IST',
  vibe: 'Warm, founder-friendly & crisp',
  targetCustomers: 'D2C founders, clinics & local retail brands',
  greetingContext: 'Share studio hours, Brand Sprint pricing, and offer a callback slot politely.',
  enabled: true,
};

export const DEMO_FEED_ITEMS: {
  type: FeedItemType;
  title: string;
  content: string;
  priceHint: string | null;
  active: boolean;
  sortOrder: number;
}[] = [
  {
    type: 'SERVICE',
    title: '2-Week Brand Sprint',
    content: 'Logo, packaging identity, social templates, and launch kit for Indian D2C founders.',
    priceHint: '₹35,000',
    active: true,
    sortOrder: 1,
  },
  {
    type: 'SERVICE',
    title: 'Monthly Design Retainer',
    content: 'Ongoing campaign creatives, pitch decks, and storefront banners with 48-hr turnaround.',
    priceHint: '₹28,000 / mo',
    active: true,
    sortOrder: 2,
  },
  {
    type: 'FAQ',
    title: 'Discovery Call & Onboarding',
    content: 'First 20-minute requirement call is free. Share your brief on WhatsApp after this call.',
    priceHint: null,
    active: true,
    sortOrder: 3,
  },
  {
    type: 'POLICY',
    title: 'Payment & GST Policy',
    content: '50% advance via UPI or NEFT to lock your sprint week; GST invoices issued for all retainers.',
    priceHint: null,
    active: true,
    sortOrder: 4,
  },
  {
    type: 'HOURS',
    title: 'Studio Hours',
    content: 'Mon–Sat, 10:00 AM – 7:00 PM IST. Closed Sundays.',
    priceHint: null,
    active: true,
    sortOrder: 5,
  },
  {
    type: 'OFFER',
    title: 'Referral Audit Bonus',
    content: 'Complimentary 30-min brand & packaging audit for founder referrals.',
    priceHint: null,
    active: true,
    sortOrder: 6,
  },
];

export const DEMO_PLAYBOOKS: {
  slug: string;
  title: string;
  category: string;
  description: string;
  goalTemplate: string;
  defaultPlan: string[];
  suggestedCategory: ContactCategory;
  defaultLanguage: LangId | 'auto';
  badge: string;
  sortOrder: number;
  usageCount: number;
}[] = [
  {
    slug: 'payment-follow-up',
    title: 'Payment Follow-Up',
    category: 'Finance',
    description: 'Polite invoice & retainer follow-up with UPI / NEFT confirmation.',
    goalTemplate: 'Politely follow up on the pending invoice payment, confirm expected transfer date, and ask if they prefer UPI or NEFT.',
    defaultPlan: ['Confirm invoice receipt', 'Expected payment date', 'UPI or NEFT mode'],
    suggestedCategory: 'CLIENT',
    defaultLanguage: 'auto',
    badge: 'UPI / Invoice',
    sortOrder: 1,
    usageCount: 48,
  },
  {
    slug: 'appointment-confirmation',
    title: 'Appointment Confirmation',
    category: 'Appointments',
    description: 'Confirm slot timing, share location note, and check reschedule needs.',
    goalTemplate: 'Confirm the upcoming appointment slot, verify they have our location details, and ask if any reschedule is needed.',
    defaultPlan: ['Confirm time slot', 'Verify location details', 'Any reschedule needed?'],
    suggestedCategory: 'CLIENT',
    defaultLanguage: 'auto',
    badge: 'Slot lock',
    sortOrder: 2,
    usageCount: 39,
  },
  {
    slug: 'vendor-quote-stock',
    title: 'Vendor Quote / Stock Check',
    category: 'Vendors',
    description: 'Check stock availability, unit/bulk rate, and same-day dispatch ETA.',
    goalTemplate: 'Check if required items are in stock, ask the current bulk price quote, and confirm when they can dispatch today.',
    defaultPlan: ['Item stock availability', 'Latest price quote', 'Dispatch & delivery ETA'],
    suggestedCategory: 'VENDOR',
    defaultLanguage: 'auto',
    badge: 'Stock & rate',
    sortOrder: 3,
    usageCount: 64,
  },
  {
    slug: 'client-reschedule',
    title: 'Client Reschedule',
    category: 'Clients',
    description: 'Politely shift a meeting and lock one of two alternative slots.',
    goalTemplate: 'Politely request to move today’s meeting to either tomorrow at 11 AM or 4 PM IST, and confirm which slot suits them best.',
    defaultPlan: ['Explain schedule clash politely', 'Offer 11 AM or 4 PM tomorrow', 'Lock confirmed slot'],
    suggestedCategory: 'LEAD',
    defaultLanguage: 'auto',
    badge: 'Polite shift',
    sortOrder: 4,
    usageCount: 27,
  },
  {
    slug: 'delivery-check',
    title: 'Delivery Check',
    category: 'Logistics',
    description: 'Verify courier ETA, rider details, and security gate instructions.',
    goalTemplate: 'Check parcel dispatch status and delivery ETA today, and confirm they can leave it with gate security if needed.',
    defaultPlan: ['Current delivery ETA', 'Rider or tracking info', 'Security drop-off OK?'],
    suggestedCategory: 'VENDOR',
    defaultLanguage: 'auto',
    badge: 'ETA & gate',
    sortOrder: 5,
    usageCount: 52,
  },
];

/** Shared spam registry. Categories feed the spam shield; labels are what users see. */
export const SPAM_REGISTRY: { number: string; category: string; label: string; reports: number }[] = [
  { number: '+911406712441', category: 'loans', label: 'Telemarketing · loans', reports: 2341 },
  { number: '+918047182290', category: 'fraud', label: 'Fraud risk · asked for OTP', reports: 467 },
  { number: '+912261230098', category: 'telemarketing', label: 'Insurance sales', reports: 812 },
  { number: '+911246630229', category: 'credit_card', label: 'Credit card sales', reports: 1206 },
  { number: '+911206543210', category: 'telemarketing', label: 'Telemarketing', reports: 1532 },
  { number: '+918069451122', category: 'loans', label: 'Loan offers', reports: 988 },
  { number: '+914071230456', category: 'fraud', label: 'Fraud risk · asked for OTP', reports: 623 },
  { number: '+913340012345', category: 'telemarketing', label: 'Telemarketing', reports: 410 },
  { number: '+917947112233', category: 'loans', label: 'Loan offers', reports: 1189 },
  { number: '+911141234567', category: 'real_estate', label: 'Real estate', reports: 205 },
];

/**
 * Silent blocks (never reached the AI) for the spam shield. Together with the three spam calls above this
 * gives the prototype's week [2, 1, 3, 2, 0, 4, 2] and Telemarketing 6 · Loan offers 5 · Fraud risk 3.
 */
export const SILENT_BLOCKS: { daysAgo: number; at: [number, number]; number: string; category: string }[] = [
  { daysAgo: 0, at: [9, 12], number: '+918069451122', category: 'loans' },
  { daysAgo: 1, at: [10, 4], number: '+911206543210', category: 'telemarketing' },
  { daysAgo: 1, at: [14, 37], number: '+917947112233', category: 'loans' },
  { daysAgo: 3, at: [12, 15], number: '+913340012345', category: 'telemarketing' },
  { daysAgo: 3, at: [18, 2], number: '+914071230456', category: 'fraud' },
  { daysAgo: 4, at: [9, 41], number: '+911206543210', category: 'telemarketing' },
  { daysAgo: 4, at: [13, 9], number: '+918069451122', category: 'loans' },
  { daysAgo: 4, at: [17, 55], number: '+913340012345', category: 'telemarketing' },
  { daysAgo: 5, at: [11, 30], number: '+917947112233', category: 'loans' },
  { daysAgo: 6, at: [10, 22], number: '+911206543210', category: 'telemarketing' },
  { daysAgo: 6, at: [16, 48], number: '+914071230456', category: 'fraud' },
];

/** Extra accounts so the admin dashboards have 14 days of believable traffic + solopreneur metrics. */
export const OTHER_USERS: {
  name: string;
  phone: string;
  languages: LangId[];
  onboarded: boolean;
  activeDaysAgo: number | null;
  availabilityMode: AvailabilityMode;
  availabilityNote?: string;
  business?: {
    businessName: string;
    category: string;
    city: string;
    workingHours: string;
    moderationStatus: BusinessModerationStatus;
    moderationNote?: string;
  };
}[] = [
  {
    name: 'Ananya Iyer', phone: '+919840100201', languages: ['en', 'ta'], onboarded: true, activeDaysAgo: 0,
    availabilityMode: 'WITH_CLIENT', availabilityNote: 'In consultations till 5 PM',
    business: { businessName: 'Ananya Dental Care', category: 'Clinic', city: 'Chennai', workingHours: 'Mon–Sat, 9:30 AM – 7:30 PM', moderationStatus: 'APPROVED' },
  },
  {
    name: 'Arjun Mehta', phone: '+919820100202', languages: ['en', 'hi'], onboarded: true, activeDaysAgo: 0,
    availabilityMode: 'IN_MEETING', availabilityNote: 'GST filing review',
    business: { businessName: 'Mehta Tax & GST Advisory', category: 'CA & Tax Advisory', city: 'Mumbai', workingHours: 'Mon–Fri, 10 AM – 6:30 PM', moderationStatus: 'APPROVED' },
  },
  {
    name: 'Fatima Khan', phone: '+919900100203', languages: ['hi', 'en'], onboarded: true, activeDaysAgo: 1,
    availabilityMode: 'DEEP_WORK', availabilityNote: 'Prep batch till 3 PM',
    business: { businessName: 'Zayka Cloud Kitchen', category: 'Home Bakery & Catering', city: 'Bengaluru', workingHours: 'Tue–Sun, 10 AM – 9 PM', moderationStatus: 'FLAGGED', moderationNote: 'Promotional offer wording flagged for cold-outreach review' },
  },
  { name: 'Ravi Kumar', phone: '+919440100204', languages: ['te', 'en'], onboarded: true, activeDaysAgo: 2, availabilityMode: 'DRIVING', availabilityNote: 'On Outer Ring Road' },
  { name: 'Sneha Nair', phone: '+919895100205', languages: ['ml', 'en'], onboarded: true, activeDaysAgo: 0, availabilityMode: 'AVAILABLE' },
  { name: 'Vikram Rao', phone: '+919845100206', languages: ['kn', 'en'], onboarded: true, activeDaysAgo: 5, availabilityMode: 'AFTER_HOURS' },
  { name: 'Ananya Das', phone: '+919830100207', languages: ['bn', 'en'], onboarded: true, activeDaysAgo: 3, availabilityMode: 'AVAILABLE' },
  { name: 'Rahul Patil', phone: '+919822100208', languages: ['mr', 'hi'], onboarded: false, activeDaysAgo: null, availabilityMode: 'AVAILABLE' },
];

/** Small pools the filler calls are drawn from (English summaries; transcripts in English). */
export const FILLER = {
  out: [
    { name: 'City Pharmacy', summary: 'Medicine in stock. Delivery by 7 PM.', points: [['In stock?', 'Yes'], ['Delivery', 'By 7 PM']] },
    { name: 'Hair Studio', summary: 'Haircut booked for Saturday 11 AM.', points: [['Slot', 'Saturday, 11 AM'], ['Price', '₹350']] },
    { name: 'Gas Agency', summary: 'Cylinder delivery confirmed for tomorrow.', points: [['Delivery', 'Tomorrow'], ['Payment', 'Cash']] },
    { name: 'School Office', summary: 'Fee deadline is the 15th. Online payment works.', points: [['Deadline', '15th'], ['Mode', 'Online']] },
  ],
  in: [
    { name: 'Delivery partner', summary: 'Parcel delivered to the security desk.', points: [['Caller', 'Courier'], ['Action', 'Left with security']] },
    { name: 'Unknown · Bengaluru', summary: 'Survey call. Declined politely.', points: [['Caller', 'Survey'], ['You', 'Declined']] },
    { name: 'Bank branch', summary: 'Branch asked you to visit for KYC update.', points: [['Caller', 'Bank'], ['Reason', 'KYC update']] },
  ],
  spam: [
    { name: 'Spam', summary: 'Loan offer. Blocked and reported.', points: [['Category', 'Loan offers'], ['Action', 'Blocked']], category: 'loans' },
    { name: 'Spam', summary: 'Telemarketing call. Blocked silently.', points: [['Category', 'Telemarketing'], ['Action', 'Blocked']], category: 'telemarketing' },
  ],
} as const;
