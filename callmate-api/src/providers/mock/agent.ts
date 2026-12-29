import { derivePlan, type ContactCategory, type LangId, type TranscriptLine } from '@callmate/shared';
import type {
  BusinessDraftInput, BusinessDraftResult, CallAgentProvider, CallOutcome, DetectedCallbackDraft,
  InstructionResponse, LiveTurnResult, OutboundSessionView, OutboundTask, Persona, PlanInput,
  ScreeningAction, ScreeningContext, ScreeningEnding, ScreeningKind, ScreeningReplyResult, ScreeningScript,
  ScreeningSessionView, ScriptLine,
} from '../types';
import { findPreset } from './presets';
import { COURIER, SPAM_CALLER, courierAction, courierReply, courierScript, spamScript } from './screening';
import { SPOKEN, spokenFor, type SpokenCopy } from './spoken';
import { detectCallbacksFromTranscript, extractContactMemoriesFromCall, generateStarterBusinessDraft } from './solopreneur';

const OPT_OUT = /\b(don'?t|do not|never) call (me |us |this number )?again\b/i;

const lowerFirst = (s: string) => s.replace(/^./, m => m.toLowerCase());
const stripEnd = (s: string) => s.trim().replace(/[.?!]+$/, '');

/** A fixed line in the call's language, with the English wording as its translation. */
function say(lang: LangId, who: ScriptLine['who'], pick: (copy: SpokenCopy) => string): ScriptLine {
  const tr = pick(SPOKEN.en);
  return lang === 'en' ? { who, text: tr } : { who, text: pick(spokenFor(lang)), tr };
}

/** The prototype's `generic()` script for goals that don't match a preset. */
function genericScript(task: OutboundTask): ScriptLine[] {
  const you = task.persona.userName;
  const lang = task.language;
  const lines: ScriptLine[] = [
    { who: 'cm', text: task.opening.text, ...(task.opening.tr ? { tr: task.opening.tr } : {}) },
    say(lang, 'them', c => c.goAhead),
  ];
  task.plan.forEach((p, k) => {
    const item = lowerFirst(p.replace(/[.?!]+$/, ''));
    lines.push({ ...say(lang, 'cm', c => c.check(you, item)), ask: k });
    lines.push({ ...say(lang, 'them', c => c.answers[k % 3]), goals: [[k, 'Agreed']] });
  });
  lines.push(say(lang, 'cm', c => c.done(you)));
  return lines;
}

/**
 * Scripted stand-in for a real voice agent. Replays the prototype conversations verbatim (presets
 * when contact + goal + language match exactly) and the prototype's generic script otherwise.
 */
export class MockCallAgent implements CallAgentProvider {
  readonly name = 'mock';

  plan(input: PlanInput): string[] {
    const preset = input.contact && findPreset(input.contact.phone, input.goal, input.persona, input.language);
    return preset ? preset.plan(input.persona) : derivePlan(input.goal);
  }

  outboundScript(task: OutboundTask): ScriptLine[] {
    const preset = findPreset(task.contact.phone, task.goal, task.persona, task.language);
    return preset ? preset.script(task.persona, task.opening) : genericScript(task);
  }

  respondToInstruction(session: OutboundSessionView, text: string): InstructionResponse {
    const you = session.task.persona.userName;
    const lang = session.task.language;
    if (/\bwrap( it)? up\b/i.test(text)) {
      return { lines: [say(lang, 'cm', c => c.wrapUp(you))], replaceRest: true };
    }
    return {
      lines: [
        say(lang, 'cm', c => c.oneMore(you, lowerFirst(stripEnd(text)))),
        say(lang, 'them', c => c.noted),
      ],
    };
  }

  takeoverLine(persona: Persona, lang: LangId = 'en'): ScriptLine {
    return say(lang, 'cm', c => c.takeover(persona.userName));
  }

  async nextLiveTurn(session: OutboundSessionView, callerSpeech: string): Promise<LiveTurnResult> {
    const { task } = session;
    const lang = task.language;
    const copy = spokenFor(lang);
    const you = task.persona.userName;
    if (OPT_OUT.test(callerSpeech)) {
      const tr = SPOKEN.en.optOut;
      return { replyText: copy.optOut, ...(lang !== 'en' ? { replyTranslation: tr } : {}), optOut: true, done: true };
    }
    const unanswered = task.plan.map((label, idx) => ({ idx, label })).filter(g => !session.results[g.idx]);
    const current = unanswered[0];
    const next = unanswered[1];
    const answeredGoals: [number, string][] = current ? [[current.idx, 'Noted']] : [];
    if (next) {
      const q = lowerFirst(stripEnd(next.label));
      const tr = SPOKEN.en.next(q);
      return {
        replyText: copy.next(q),
        ...(lang !== 'en' ? { replyTranslation: tr } : {}),
        askingGoalIndex: next.idx,
        answeredGoals,
        done: false,
      };
    }
    const tr = SPOKEN.en.done(you);
    return {
      replyText: copy.done(you),
      ...(lang !== 'en' ? { replyTranslation: tr } : {}),
      answeredGoals,
      done: true,
    };
  }

  screeningScript(kind: ScreeningKind, ctx: ScreeningContext): ScreeningScript {
    return kind === 'spam' ? spamScript(ctx) : courierScript(ctx.persona, ctx);
  }

  replyLines(session: ScreeningSessionView, reply: { key?: string; text?: string }): ScreeningReplyResult {
    return courierReply(
      session.context.persona,
      reply,
      session.context.language ?? session.script.caller.language,
      session.context.businessBrief,
      session.script.intent?.callerName ?? COURIER.callerName,
    );
  }

  screeningAction(session: ScreeningSessionView, action: ScreeningAction): ScriptLine[] {
    return courierAction(session.context.persona, action, session.context.language ?? session.script.caller.language);
  }

  detectCallbacks(input: {
    lines: TranscriptLine[];
    summary: string;
    callerName: string;
    callerPhone: string;
    language: LangId;
    now?: Date;
  }): DetectedCallbackDraft[] {
    return detectCallbacksFromTranscript(input);
  }

  extractMemories(input: {
    lines: TranscriptLine[];
    summary: string;
    points: { label: string; value: string }[];
    contactName: string;
    contactCategory?: ContactCategory;
    existingFacts?: string[];
  }): string[] {
    return extractContactMemoriesFromCall(input);
  }

  generateBusinessBrief(input: BusinessDraftInput): BusinessDraftResult {
    return generateStarterBusinessDraft(input);
  }

  summarise(s: { kind: 'outbound'; view: OutboundSessionView } | { kind: 'screening'; view: ScreeningSessionView; ending: ScreeningEnding }): CallOutcome {
    return s.kind === 'outbound' ? this.summariseOutbound(s.view) : this.summariseScreening(s.view, s.ending);
  }

  private summariseOutbound(v: OutboundSessionView): CallOutcome {
    const { task } = v;
    const preset = findPreset(task.contact.phone, task.goal, task.persona, task.language);
    const answered = v.results.filter(Boolean).join(', ');
    const summary = v.ending === 'done'
      ? (preset?.summary ?? `${task.contact.name} agreed to everything ${task.persona.assistant} asked.`)
      : v.tookOver ? `You took over the call. ${answered || 'Nothing answered before that'}.`
        : v.connected ? `Call ended early. ${answered || 'Nothing answered yet'}.`
          : 'Call cancelled before anyone answered.';
    return {
      summary,
      points: task.plan.map((label, i) => ({ label, value: v.results[i] || 'Not answered' })),
      followUps: v.ending === 'done' ? (preset?.followUps ?? ['Remind me to follow up tomorrow']) : [],
      optOut: v.lines.some(l => l.who === 'them' && OPT_OUT.test(l.text)),
    };
  }

  private summariseScreening(v: ScreeningSessionView, ending: ScreeningEnding): CallOutcome {
    if (ending.how === 'spam_blocked') {
      const reports = v.context.registry?.reports ?? SPAM_CALLER.reports;
      return {
        summary: `${v.script.caller.label} call. Blocked and reported.`,
        points: [{ label: 'Category', value: v.script.caller.label }, { label: 'Reports', value: `${reports.toLocaleString('en-IN')} people` }],
        followUps: [],
      };
    }
    const isDefaultCourier =
      !v.context.businessBrief &&
      !v.context.callerContact &&
      (!v.context.availability || (v.context.availability.mode === 'AVAILABLE' && !v.context.availability.quietActive));

    if (isDefaultCourier) {
      const caller = { label: 'Caller', value: COURIER.pointCaller };
      const reason = { label: 'Reason', value: COURIER.reason };
      switch (ending.how) {
        case 'replied':
          return { summary: `Parcel at the gate. You replied: “${ending.label}”.`, points: [caller, reason, { label: 'You replied', value: ending.label }], followUps: [...COURIER.followUps] };
        case 'declined':
          return { summary: 'Declined. Ravi said a parcel is waiting at the gate.', points: [caller, reason, { label: 'You', value: 'Declined' }], followUps: [...COURIER.followUps] };
        case 'blocked':
          return { summary: 'You blocked this number.', points: [caller, { label: 'Action', value: 'Blocked' }], followUps: [] };
        case 'picked_up':
          return { summary: 'You took the call from Ravi about a parcel at the gate.', points: [caller, reason, { label: 'You', value: 'Picked up' }], followUps: [...COURIER.followUps] };
      }
    }

    const callerName = v.script.intent?.callerName ?? v.script.caller.recordName;
    const callerVal = v.script.intent?.org ? `${callerName}, ${v.script.intent.org}` : callerName;
    const reasonVal = v.script.intent?.reason ?? 'Screened call';
    const caller = { label: 'Caller', value: callerVal };
    const reason = { label: 'Reason', value: reasonVal };
    switch (ending.how) {
      case 'replied':
        return { summary: `${reasonVal} You replied: “${ending.label}”.`, points: [caller, reason, { label: 'You replied', value: ending.label }], followUps: [`Follow up with ${callerName}`] };
      case 'declined':
        return { summary: `Declined. ${callerName}: ${reasonVal}`, points: [caller, reason, { label: 'You', value: 'Declined' }], followUps: [`Call back ${callerName}`] };
      case 'blocked':
        return { summary: 'You blocked this number.', points: [caller, { label: 'Action', value: 'Blocked' }], followUps: [] };
      case 'picked_up':
        return { summary: `You took the call from ${callerName}. ${reasonVal}`, points: [caller, reason, { label: 'You', value: 'Picked up' }], followUps: [] };
    }
  }
}
