import type { ContactCategory, LangId, TranscriptLine } from '@callmate/shared';
import type { BusinessDraftInput, BusinessDraftResult, DetectedCallbackDraft } from '../types';

const IST_OFFSET_MS = 330 * 60_000;

function istDateAt(now: Date, hour24: number, minute: number, addDays = 0): Date {
  const istNow = new Date(now.getTime() + IST_OFFSET_MS);
  const y = istNow.getUTCFullYear();
  const m = istNow.getUTCMonth();
  const d = istNow.getUTCDate() + addDays;
  const targetUtcMs = Date.UTC(y, m, d, hour24, minute, 0, 0) - IST_OFFSET_MS;
  return new Date(targetUtcMs);
}

const CALLBACK_VERB_RE = /\b(call\s*(?:me|us)?\s*(?:back)?|ring\s*(?:me|us)?\s*(?:back)?|try\s*(?:calling\s*)?(?:again|after)|reach\s*(?:out|back)|follow\s*up(?:\s*call)?|connect\s*back|call\s*(?:again|later|tomorrow|this\s*(?:evening|afternoon|morning)))\b|கால்\s*பண்ண|மீண்டும்\s*கால்|कॉल\s*कर|दोबारा\s*कॉल/i;
const TIME_RE = /\b(?:at|after|around|by|before)?\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?\b/i;
const REL_HOURS_RE = /\bin\s+(\d{1,2})\s*(hour|hours|hr|hrs|minute|minutes|min|mins)\b/i;

function parseCallbackDate(text: string, now: Date): Date | null {
  const rel = text.match(REL_HOURS_RE);
  if (rel) {
    const qty = Number(rel[1]);
    const isMin = rel[2].startsWith('m');
    return new Date(now.getTime() + qty * (isMin ? 60_000 : 3_600_000));
  }
  const hasTomorrow = /\btomorrow|நாளை|कल\b/i.test(text);
  const hasEvening = /\b(evening|tonight|மாலை|शाम)\b/i.test(text);
  const hasMorning = /\b(morning|காலை|सुबह)\b/i.test(text);
  const hasAfternoon = /\b(afternoon|மதியம்|दोपहर)\b/i.test(text);

  const tm = text.match(TIME_RE);
  if (tm && tm[1]) {
    let hr = Number(tm[1]);
    const min = tm[2] ? Number(tm[2]) : 0;
    const mer = tm[3]?.replace(/\./g, '').toLowerCase();
    if (hr >= 1 && hr <= 23 && min >= 0 && min <= 59) {
      if (mer === 'pm' && hr < 12) hr += 12;
      else if (mer === 'am' && hr === 12) hr = 0;
      else if (!mer) {
        // Indian daytime default when someone says "after 8" or "at 5": 1..7 -> PM, 8..11 -> PM if evening/after, else AM
        if (hasEvening || /\bafter\s+8\b/i.test(text)) {
          if (hr < 12) hr += 12;
        } else if (hr >= 1 && hr <= 7 && !hasMorning) {
          hr += 12;
        }
      }
      const candidate = istDateAt(now, hr, min, hasTomorrow ? 1 : 0);
      if (!hasTomorrow && candidate.getTime() <= now.getTime() + 5 * 60_000) {
        return istDateAt(now, hr, min, 1);
      }
      return candidate;
    }
  }
  if (hasTomorrow) return istDateAt(now, hasEvening ? 17 : hasAfternoon ? 14 : 10, 0, 1);
  if (hasEvening) {
    const c = istDateAt(now, 18, 0, 0);
    return c.getTime() > now.getTime() + 5 * 60_000 ? c : istDateAt(now, 18, 0, 1);
  }
  if (/\b(later|free\s*after)\b/i.test(text)) {
    return new Date(now.getTime() + 2 * 3_600_000);
  }
  return null;
}

export function detectCallbacksFromTranscript(input: {
  lines: TranscriptLine[];
  summary: string;
  callerName: string;
  callerPhone: string;
  language: LangId;
  now?: Date;
}): DetectedCallbackDraft[] {
  const now = input.now ?? new Date();
  const texts = [
    ...input.lines.filter(l => l.who === 'them' || l.who === 'cm').flatMap(l => [l.text, ...(l.tr ? [l.tr] : [])]),
    input.summary,
  ];

  for (const raw of texts) {
    if (!CALLBACK_VERB_RE.test(raw)) continue;
    const when = parseCallbackDate(raw, now);
    if (!when) continue;
    const clean = raw.replace(/^okay,?\s*/i, '').trim();
    const reason = clean.length > 140 ? `${clean.slice(0, 137)}…` : clean;
    return [{
      targetName: input.callerName,
      targetPhone: input.callerPhone,
      reason: `Follow up: ${reason}`,
      scheduledForIso: when.toISOString(),
      language: input.language,
    }];
  }
  return [];
}

export function extractContactMemoriesFromCall(input: {
  lines: TranscriptLine[];
  summary: string;
  points: { label: string; value: string }[];
  contactName: string;
  contactCategory?: ContactCategory;
  existingFacts?: string[];
}): string[] {
  const existing = new Set((input.existingFacts ?? []).map(f => f.trim().toLowerCase()));
  const candidates: string[] = [];

  const meaningfulPoints = input.points
    .filter(p => p.value && !/not answered|declined|blocked/i.test(p.value))
    .map(p => `${p.label.replace(/\?$/, '')}: ${p.value}`);

  if (meaningfulPoints.length >= 2) {
    candidates.push(`${meaningfulPoints[0]} · ${meaningfulPoints[1]}`);
  } else if (meaningfulPoints.length === 1) {
    candidates.push(meaningfulPoints[0]);
  }

  const allText = input.lines
    .filter(l => l.who === 'them')
    .map(l => l.tr || l.text)
    .join(' ');

  const prefMatches: string[] = [];
  const priceMatch = allText.match(/(?:₹|rs\.?\s*)\s?\d[\d,]*(?:\s*(?:visit charge|fee|total|per\s+\w+|advance|cash on delivery|upi))?/i);
  if (priceMatch) prefMatches.push(`Quoted ${priceMatch[0].trim()}`);
  if (/\bupi\b/i.test(allText)) prefMatches.push('Prefers UPI payment');
  else if (/\bcash on delivery\b/i.test(allText)) prefMatches.push('Accepts cash on delivery');
  if (/\bwhatsapp\b/i.test(allText)) prefMatches.push('Prefers updates on WhatsApp');
  if (/\bgst\b/i.test(allText)) prefMatches.push('Requests GST invoice');

  if (prefMatches.length) candidates.push(prefMatches.slice(0, 2).join(' · '));
  else if (input.summary && !/cancelled|declined|blocked/i.test(input.summary)) {
    candidates.push(input.summary.length > 140 ? `${input.summary.slice(0, 137)}…` : input.summary);
  }

  const deduped: string[] = [];
  for (const c of candidates) {
    const clean = c.trim();
    if (clean.length < 4) continue;
    const key = clean.toLowerCase();
    if (existing.has(key) || deduped.some(d => d.toLowerCase() === key)) continue;
    deduped.push(clean);
    if (deduped.length >= 2) break;
  }
  return deduped;
}

export function generateStarterBusinessDraft(input: BusinessDraftInput): BusinessDraftResult {
  const cat = input.category.trim();
  const city = input.city.trim();
  const vibe = input.vibe.trim();
  const customers = input.targetCustomers.trim();
  const name = input.businessName?.trim() || `${city} ${cat}`;
  const lower = cat.toLowerCase();

  let serviceTitle = 'Core Consultation & Booking';
  let serviceContent = `Personalized ${cat.toLowerCase()} sessions for ${customers} in ${city}.`;
  let priceHint: string | null = '₹1,500 onwards';
  let faqTitle = 'Turnaround & Onboarding';
  let faqContent = `We reply within 2 hours on WhatsApp and share a clear timeline before starting.`;
  let policyTitle = 'Booking & Payment Policy';
  let policyContent = 'UPI, bank transfer and GST invoices supported. Free reschedule with 4 hours notice.';
  let offerTitle = 'Introductory Discovery Call';
  let offerContent = `Complimentary 15-min requirement call for new ${customers} in ${city}.`;
  let hours = 'Mon–Sat, 10:00 AM – 7:00 PM IST';

  if (/clinic|dental|doctor|physio|health|medical/i.test(lower)) {
    serviceTitle = 'In-Clinic Consultation';
    serviceContent = `30-minute consultation for ${customers} with digital prescription & follow-up.`;
    priceHint = '₹600';
    faqTitle = 'Walk-ins & Reports';
    faqContent = 'Prior slots preferred; please carry previous prescriptions or lab reports.';
    policyTitle = 'Rescheduling & UPI';
    policyContent = 'Pay via UPI or card at reception. Reschedule up to 2 hours prior.';
    offerTitle = 'Follow-up Review';
    offerContent = '1 complimentary follow-up check-in within 7 days of first visit.';
    hours = 'Mon–Sat, 9:30 AM – 1:30 PM & 4:30 PM – 8:00 PM';
  } else if (/bakery|cake|food|kitchen|tiffin|cafe|cater/i.test(lower)) {
    serviceTitle = 'Custom Orders & Daily Menu';
    serviceContent = `Freshly prepared batches in ${city} tailored for ${customers}.`;
    priceHint = '₹450 onwards';
    faqTitle = 'Delivery & Pickup';
    faqContent = `Same-day local delivery across ${city} for orders placed before 2 PM.`;
    policyTitle = 'Advance & Allergens';
    policyContent = '50% UPI advance for custom orders; eggless and low-sugar options available.';
    offerTitle = 'Weekend Tasting Box';
    offerContent = '10% off on first bulk or family celebration order.';
    hours = 'Tue–Sun, 9:00 AM – 8:30 PM IST';
  } else if (/design|brand|studio|consult|tax|ca|legal|agency|freelance/i.test(lower)) {
    serviceTitle = 'Sprint & Monthly Retainer';
    serviceContent = `End-to-end execution for ${customers} with weekly check-ins.`;
    priceHint = '₹15,000 / sprint';
    faqTitle = 'How to Get Started';
    faqContent = 'Share your brief on WhatsApp or ask Callmate to book a 20-minute discovery call.';
    policyTitle = 'Invoices & Milestones';
    policyContent = 'GST invoice issued per milestone; UPI / NEFT within 7 days.';
    offerTitle = 'Founder Quick-Audit';
    offerContent = 'Free 15-minute audit call for referrals in your network.';
  }

  return {
    profile: {
      businessName: name,
      category: cat,
      city,
      locationNote: `${city} · Central pickup & virtual calls`,
      workingHours: hours,
      vibe,
      targetCustomers: customers,
      greetingContext: `Tone is ${vibe.toLowerCase()}. Share hours, pricing hints, and offer a callback slot politely.`,
      enabled: true,
    },
    items: [
      { type: 'SERVICE', title: serviceTitle, content: serviceContent, priceHint, active: true, sortOrder: 1 },
      { type: 'FAQ', title: faqTitle, content: faqContent, priceHint: null, active: true, sortOrder: 2 },
      { type: 'POLICY', title: policyTitle, content: policyContent, priceHint: null, active: true, sortOrder: 3 },
      { type: 'HOURS', title: 'Working Hours', content: hours, priceHint: null, active: true, sortOrder: 4 },
      { type: 'OFFER', title: offerTitle, content: offerContent, priceHint: null, active: true, sortOrder: 5 },
    ],
  };
}
