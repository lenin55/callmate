/**
 * The prototype's two incoming calls (prototype/index.html, `incoming` and `spam` screens), with
 * English verbatim from the prototype and natural localized variants when the user's defaultLanguage
 * (or simulated screening language) is another supported Indian language.
 */
import { AVAILABILITY_INFO, formatPhone, hueOf, initialsOf, type LangId } from '@callmate/shared';
import type { BusinessBriefContext, Persona, ScreeningContext, ScreeningScript, ScriptLine } from '../types';
import { LOCALIZED } from './screening-copy';

export const COURIER = {
  number: '+919840123456',
  numberDisplay: '+91 98401 23456',
  location: 'Chennai, Tamil Nadu',
  callerName: 'Ravi',
  org: 'SwiftDrop Courier',
  recordName: 'Ravi · SwiftDrop Courier',
  pointCaller: 'Ravi, SwiftDrop Courier',
  reason: 'Parcel at the gate',
  followUps: ['Save Ravi as a contact', 'Remind me to collect the parcel'],
} as const;

export const SPAM_CALLER = {
  number: '+911246630229',
  numberDisplay: '+91 124 6630 229',
  location: 'Gurugram',
  category: 'credit_card',
  label: 'Credit card sales',
  reports: 1206,
} as const;

/** Preset replies: [what the assistant relays, what Ravi answers, how the reply is labelled]. */
export const COURIER_REPLIES: Record<string, [say: string, answer: string, label: string]> = {
  security: ['please leave it with security at the gate.', 'Okay sir, I’ll leave it with security.', 'Leave it with security'],
  come: ['he’ll come down in five minutes.', 'Okay, I’ll wait at the gate.', 'Coming down in 5 min'],
  later: ['please call back after 8 PM.', 'Okay, I’ll try after 8.', 'Call back after 8 PM'],
};

const REPLY_OPTIONS = [
  { key: 'security', label: 'Leave it with security' },
  { key: 'come', label: 'I’ll come down in 5 min' },
  { key: 'later', label: 'Call back after 8 PM' },
];

const ravi = (text: string, tr?: string): ScriptLine => ({ who: 'them', name: COURIER.callerName, text, ...(tr ? { tr } : {}) });
/** `text` in the call's language with its English translation, or just the English on an English call. */
const localized = (text: string | undefined, en: string) => (text === undefined ? { text: en } : { text, tr: en });

function briefSnippet(brief: BusinessBriefContext): string {
  const parts: string[] = [brief.businessName];
  if (brief.workingHours) parts.push(`hours ${brief.workingHours}`);
  const firstItem = brief.items[0];
  if (firstItem) parts.push(`${firstItem.title}${firstItem.priceHint ? ` (${firstItem.priceHint})` : ''}: ${firstItem.content}`);
  return parts.join(' · ');
}

export function courierScript(p: Persona, ctx: ScreeningContext): ScreeningScript {
  const lang: LangId = ctx.language ?? ctx.callerContact?.language ?? 'en';
  const avail = ctx.availability;
  const nonAvailMode = avail && avail.mode !== 'AVAILABLE' ? AVAILABILITY_INFO[avail.mode] : null;
  const hasBrief = Boolean(ctx.businessBrief && (ctx.businessBrief.items.length > 0 || ctx.businessBrief.workingHours || ctx.businessBrief.locationNote));
  const isVip = Boolean(avail?.isVipBypass);
  const customContact = ctx.callerContact ?? null;

  // Preserve exact prototype courier script when no availability mode, business brief, or custom contact is active
  if (!nonAvailMode && !avail?.quietActive && !hasBrief && !customContact) {
    const enOpen = ctx.opening.tr ?? ctx.opening.text;
    const enLines: [string, string, string] = [
      `${enOpen} May I know who's calling and why?`,
      `Hi, I'm Ravi from SwiftDrop Courier. I have a parcel for ${p.userName}. Nobody's answering at the gate.`,
      'Thanks, Ravi. Please hold a moment while I check with him.',
    ];
    const loc = lang === 'en' ? null : LOCALIZED[lang];
    const lines: ScriptLine[] = loc
      ? [
          { who: 'cm', text: `${ctx.opening.text} ${loc.askWho}`, tr: enLines[0] },
          { who: 'them', name: 'Caller', text: loc.courierIntro(p.userName), tr: enLines[1] },
          { who: 'cm', text: loc.holdOn, tr: enLines[2] },
        ]
      : [
          { who: 'cm', text: `${ctx.opening.text} May I know who's calling and why?` },
          { who: 'them', name: 'Caller', text: enLines[1] },
          { who: 'cm', text: enLines[2] },
        ];

    return {
      caller: {
        number: COURIER.number, numberDisplay: COURIER.numberDisplay, location: COURIER.location, label: 'Unknown number',
        recordName: COURIER.recordName, language: lang, hue: 250, initials: 'R',
      },
      tags: [{ text: 'First-time caller', tone: 'neutral' }],
      lines,
      intent: {
        callerName: COURIER.callerName,
        org: COURIER.org,
        reason: 'Has a parcel for you and is waiting at the gate.',
        html: '<b>Ravi from SwiftDrop Courier</b> has a parcel for you and is waiting at the gate.',
        tags: [{ text: 'Delivery · likely genuine', tone: 'ok', icon: 'box' }],
        replies: REPLY_OPTIONS,
      },
    };
  }

  const callerName = customContact ? customContact.name : COURIER.callerName;
  const callerOrg = customContact ? (customContact.tag ?? null) : COURIER.org;
  const callerNum = customContact ? customContact.phone : COURIER.number;
  const callerDisplay = formatPhone(callerNum);
  const statusPhrase = nonAvailMode
    ? `${p.userName} is ${nonAvailMode.screeningHint}${avail?.note ? ` (${avail.note})` : ''}.`
    : avail?.quietActive
      ? `${p.userName} is currently in quiet hours.`
      : '';
  const briefLine = ctx.businessBrief
    ? ` For ${ctx.businessBrief.businessName}${ctx.businessBrief.workingHours ? ` (open ${ctx.businessBrief.workingHours})` : ''}, I can also answer basic enquiries.`
    : '';
  const loc = lang === 'en' ? null : LOCALIZED[lang];
  const enOpening = ctx.opening.tr ?? ctx.opening.text;
  const enPrompt = (open: string, busy: string, brief: string) => isVip
    ? `${open} Since you're a VIP contact, I'll connect you right through — may I confirm what this is regarding?`
    : `${open}${busy ? ` ${busy}` : ''}${brief} May I know who's calling and why?`;
  const note = avail?.note ? ` (${avail.note})` : '';
  // Local wording says only that the user can't take the call, so its translation says the same.
  const localPrompt = loc && {
    text: [
      ctx.opening.text,
      ...(isVip ? [loc.vipAsk] : [
        ...(statusPhrase ? [loc.busy(p.userName, nonAvailMode ? note : '')] : []),
        ...(ctx.businessBrief ? [loc.briefOffer(ctx.businessBrief.businessName)] : []),
        loc.askWho,
      ]),
    ].join(' '),
    tr: isVip
      ? `${enOpening} I'll connect you right through. May I know what this is about?`
      : enPrompt(
          enOpening,
          statusPhrase && `${p.userName} can't take calls right now${nonAvailMode ? note : ''}.`,
          ctx.businessBrief ? ` You can also ask me about ${ctx.businessBrief.businessName}.` : '',
        ),
  };

  const callerSpeech = customContact
    ? `Hi, it's ${customContact.name}. Could you check when ${p.userName} is free for a quick call around 5 PM?`
    : ctx.businessBrief
      ? `Hi, I'm Ravi checking on ${ctx.businessBrief.businessName}'s availability and pricing today.`
      : `Hi, I'm Ravi from SwiftDrop Courier calling for ${p.userName}. Please let him know I can call back at 5 PM if he's busy.`;

  const assistantHold = isVip
    ? `Connecting you through to ${p.userName} right away.`
    : ctx.businessBrief?.items[0]
      ? `Thanks ${callerName}. Quick note: ${briefSnippet(ctx.businessBrief)}. Please hold a moment while I check with ${p.userName}.`
      : `Thanks ${callerName}. Please hold a moment while I check with ${p.userName}.`;

  const localSpeech = loc
    ? customContact
      ? loc.contactAsk(customContact.name, p.userName)
      : ctx.businessBrief
        ? loc.briefAsk(ctx.businessBrief.businessName)
        : loc.callbackOffer(p.userName)
    : undefined;
  const localHold = loc
    ? isVip
      ? loc.vipHold(p.userName)
      : ctx.businessBrief?.items[0]
        ? loc.briefHold(briefSnippet(ctx.businessBrief), p.userName)
        : loc.hold(p.userName)
    : undefined;

  const tags: ScreeningScript['tags'] = [];
  if (isVip) tags.push({ text: 'VIP · Ring through', tone: 'ok', icon: 'sparkle' });
  if (nonAvailMode) tags.push({ text: nonAvailMode.label, tone: 'neutral', icon: 'clock' });
  else if (avail?.quietActive) tags.push({ text: 'Quiet hours', tone: 'neutral', icon: 'moon' });
  if (ctx.businessBrief) tags.push({ text: 'Callmate Brief active', tone: 'ok', icon: 'book' });
  if (!tags.length) tags.push({ text: 'First-time caller', tone: 'neutral' });

  const replies = [
    ...(hasBrief ? [{ key: 'brief', label: 'Share Business Brief' }] : []),
    ...(nonAvailMode || avail?.quietActive
      ? [
          { key: 'cb_5pm', label: 'Call back at 5 PM' },
          { key: 'later', label: 'Call back after 8 PM' },
        ]
      : REPLY_OPTIONS),
  ];

  const intentReason = customContact
    ? `Requested a quick catch-up call around 5 PM.`
    : ctx.businessBrief
      ? `Asked about ${ctx.businessBrief.businessName} services & hours.`
      : 'Has a parcel and offered to call back at 5 PM.';

  return {
    caller: {
      number: callerNum,
      numberDisplay: callerDisplay,
      location: customContact ? 'Saved contact' : COURIER.location,
      label: customContact ? customContact.name : 'Unknown number',
      recordName: customContact ? customContact.name : COURIER.recordName,
      language: lang,
      hue: customContact ? hueOf(customContact.name) : 250,
      initials: customContact ? initialsOf(customContact.name) : 'R',
    },
    tags,
    lines: [
      { who: 'cm', ...(localPrompt ?? { text: enPrompt(ctx.opening.text, statusPhrase, briefLine) }) },
      { who: 'them', name: callerName, ...localized(localSpeech, callerSpeech) },
      { who: 'cm', ...localized(localHold, assistantHold) },
    ],
    intent: {
      callerName,
      org: callerOrg,
      reason: intentReason,
      html: `<b>${callerName}${callerOrg ? ` (${callerOrg})` : ''}</b>: ${intentReason}`,
      tags: isVip ? [{ text: 'VIP priority', tone: 'ok', icon: 'sparkle' }] : [{ text: hasBrief ? 'Business enquiry' : 'Callback offered', tone: 'ok', icon: 'msg' }],
      replies,
    },
  };
}

export function spamScript(ctx: ScreeningContext): ScreeningScript {
  const lang: LangId = ctx.language ?? 'en';
  const reports = ctx.registry?.reports ?? SPAM_CALLER.reports;
  const enOpen = ctx.opening.tr ?? ctx.opening.text;
  const enLines: [string, string, string] = [
    `${enOpen} He doesn't take sales calls.`,
    'Sir, you are eligible for a lifetime-free credit card upgrade…',
    'Please remove this number from your list. Ending the call now.',
  ];
  const loc = lang === 'en' ? null : LOCALIZED[lang];
  const lines: ScriptLine[] = loc
    ? [
        { who: 'cm', text: `${ctx.opening.text} ${loc.spamNoSales}`, tr: enLines[0] },
        { who: 'them', name: 'Caller', text: loc.spamPitch, tr: enLines[1] },
        { who: 'cm', text: loc.spamBye, tr: enLines[2] },
      ]
    : [
        { who: 'cm', text: `${ctx.opening.text} He doesn't take sales calls.` },
        { who: 'them', name: 'Caller', text: enLines[1] },
        { who: 'cm', text: enLines[2] },
      ];

  return {
    caller: {
      number: SPAM_CALLER.number, numberDisplay: SPAM_CALLER.numberDisplay, location: SPAM_CALLER.location,
      label: ctx.registry?.label ?? SPAM_CALLER.label, recordName: SPAM_CALLER.numberDisplay, language: lang, hue: null, initials: null,
    },
    tags: [{ text: `${reports.toLocaleString('en-IN')} people reported this`, tone: 'bad', icon: 'alert' }],
    lines,
    intent: null,
  };
}

export function courierReply(
  p: Persona,
  reply: { key?: string; text?: string },
  lang: LangId = 'en',
  brief?: BusinessBriefContext | null,
  callerName: string = COURIER.callerName,
): { lines: ScriptLine[]; label: string } {
  const loc = lang === 'en' ? null : LOCALIZED[lang];
  if (reply.key === 'brief' && brief) {
    const summary = briefSnippet(brief);
    const say = `${callerName}, here are ${brief.businessName}'s details from ${p.userName}: ${summary}. Thank you!`;
    return {
      lines: [
        { who: 'cm', ...localized(loc?.briefReply(brief.businessName, summary), say) },
        { who: 'them', name: callerName, ...localized(loc?.briefThanks, 'Thanks, that is very helpful!') },
      ],
      label: 'Shared Business Brief',
    };
  }
  if (reply.key === 'cb_5pm') {
    const say = `${callerName}, ${p.userName} says please call back at 5 PM. Thank you!`;
    return {
      lines: [
        { who: 'cm', ...localized(loc?.callAt5[0](p.userName), say) },
        { who: 'them', name: callerName, ...localized(loc?.callAt5[1], "Okay, I'll call back at 5 PM.") },
      ],
      label: 'Call back at 5 PM',
    };
  }
  const key = reply.key as 'security' | 'come' | 'later' | undefined;
  const preset = key ? COURIER_REPLIES[key] : undefined;
  if (preset && key) {
    const [say, answer, label] = preset;
    const enSay = `Ravi, ${p.userName} says ${say} Thank you!`;
    if (loc) {
      const [locSay, locAns] = loc.replies[key];
      return { lines: [{ who: 'cm', text: locSay, tr: enSay }, ravi(locAns, answer)], label };
    }
    return { lines: [{ who: 'cm', text: enSay }, ravi(answer)], label };
  }
  const typed = (reply.text ?? '').trim();
  const enSay = `${callerName}, ${p.userName} says: ${typed.replace(/[.!]?$/, '.')} Thank you!`;
  if (loc) {
    return {
      lines: [{ who: 'cm', text: loc.typedRelay(p.userName, typed), tr: enSay }, { who: 'them', name: callerName, text: loc.typedAck, tr: 'Okay, got it.' }],
      label: typed,
    };
  }
  return {
    lines: [{ who: 'cm', text: enSay }, { who: 'them', name: callerName, text: 'Okay, got it.' }],
    label: typed,
  };
}

export function courierAction(p: Persona, action: 'decline' | 'block', lang: LangId = 'en'): ScriptLine[] {
  const loc = lang === 'en' ? null : LOCALIZED[lang];
  const enDecline = `${p.userName} can't take your call right now. I'll pass on your message. Thank you!`;
  const enBlock = 'This number is now blocked. Goodbye.';
  if (loc) {
    return action === 'decline'
      ? [{ who: 'cm', text: loc.declineRelay(p.userName), tr: enDecline }, ravi(loc.declineAck, 'Okay, thanks.')]
      : [{ who: 'cm', text: loc.blockBye, tr: enBlock }];
  }
  return action === 'decline'
    ? [{ who: 'cm', text: enDecline }, ravi('Okay, thanks.')]
    : [{ who: 'cm', text: enBlock }];
}
