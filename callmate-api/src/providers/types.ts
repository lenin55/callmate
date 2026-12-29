/**
 * The provider seam. Everything vendor-specific about the voice AI and the phone network sits behind
 * these two interfaces, so a real vendor can replace the scripted mocks without touching routes,
 * the live-session runtime or the database.
 *
 * Responsibilities are split deliberately:
 * - `CallAgentProvider` decides WHAT is said (plans, lines, summaries). It never dials and never
 *   decides the opening: the server renders the locked opening and `ScriptGuard` forces it first.
 * - `TelephonyProvider` moves audio (dial, hang up, bridge the user in). It never decides anything.
 * - The runtime (`src/modules/tasks/live-session.ts`, `src/modules/screening/live-screening.ts`)
 *   owns timing, state, events and persistence.
 */
import type {
  AvailabilityMode, BusinessModerationStatus, ContactCategory, ContactTone, FeedItemType, LangId,
  RenderedOpening, TranscriptLine, VoiceId } from '@callmate/shared';

/** One utterance in a call script. */
export interface ScriptLine {
  who: 'cm' | 'them' | 'you';
  text: string;
  /** English translation when the line is not in English. */
  tr?: string;
  /** Speaker label override (screening callers start as "Caller", then their name). */
  name?: string;
  /** This line asks plan goal #ask. */
  ask?: number;
  /** After this line, these goals are answered: [goalIndex, result]. */
  goals?: [number, string][];
}

/** Who the assistant speaks for, and as whom. */
export interface Persona {
  /** Assistant voice name, e.g. "Kavya", or the user's custom name for it. Not a voice id. */
  assistant: string;
  /** The voice it speaks with. */
  voice?: VoiceId;
  /** User's display name, e.g. "Lenin". */
  userName: string;
  /** Possessive references in native script, e.g. { ta: 'லெனின் அவர்களின்' }. */
  nativeRefs: Partial<Record<LangId, string>> | null;
}

export interface PartyRef {
  name: string;
  phone: string;
  language: LangId;
  tag?: string | null;
  category?: ContactCategory;
  tone?: ContactTone;
  vipBypass?: boolean;
  memories?: string[];
}

export interface BusinessBriefContext {
  businessName: string;
  category: string;
  city: string;
  locationNote?: string | null;
  workingHours?: string | null;
  vibe?: string | null;
  greetingContext?: string | null;
  moderationStatus?: BusinessModerationStatus;
  items: { type: FeedItemType; title: string; content: string; priceHint?: string | null }[];
}

export interface AvailabilityContext {
  mode: AvailabilityMode;
  until?: string | null;
  note?: string | null;
  isVipBypass?: boolean;
  quietActive?: boolean;
}

export interface PlanInput {
  goal: string;
  /** Absent in live previews before the user has picked who to call. */
  contact?: PartyRef;
  /** Omitted for live previews while the user types (language not chosen yet). */
  language?: LangId;
  persona: Persona;
  businessBrief?: BusinessBriefContext | null;
}

/** Everything an agent needs to run one outbound call. */
export interface OutboundTask {
  goal: string;
  plan: string[];
  language: LangId;
  contact: PartyRef;
  /** The locked opening the user confirmed. Must be the first thing said. */
  opening: RenderedOpening;
  persona: Persona;
  businessBrief?: BusinessBriefContext | null;
}

/** A read-only view of a call in progress, passed back to the agent for instructions and summaries. */
export interface OutboundSessionView {
  task: OutboundTask;
  /** Goal results so far, indexed like `task.plan`. */
  results: (string | undefined)[];
  lines: TranscriptLine[];
  connected: boolean;
  tookOver: boolean;
  /** How the call ended: ran to the end of the script, user ended it, or never connected. */
  ending: 'done' | 'user' | 'cancelled';
}

export interface InstructionResponse {
  /** Lines to say next (inserted right after the current line). */
  lines: ScriptLine[];
  /** Drop whatever was left of the script (e.g. "wrap up politely"). */
  replaceRest?: boolean;
}

export interface CallOutcome {
  summary: string;
  points: { label: string; value: string }[];
  followUps: string[];
  /** The other party asked not to be called again: the server adds them to the opt-out list. */
  optOut?: boolean;
}

export type ScreeningKind = 'unknown' | 'spam';
export type ScreeningTag = { text: string; tone: 'neutral' | 'ok' | 'bad'; icon?: string };

export interface ScreeningContext {
  persona: Persona;
  /** Caller / screening language (defaults to the user's defaultLanguage). */
  language?: LangId;
  /** Opening rendered for the caller's language and region. */
  opening: RenderedOpening;
  /** Registry hit for the calling number, when the mock picks a flagged caller. */
  registry?: { category: string; label: string; reports: number } | null;
  /** Active user Business Profile & Knowledge Feed ("Callmate Brief"), when enabled & approved. */
  businessBrief?: BusinessBriefContext | null;
  /** Current availability status & VIP bypass context. */
  availability?: AvailabilityContext;
  /** Matched saved contact when simulating or receiving a call from a known contact. */
  callerContact?: PartyRef | null;
}

/** What the agent learnt and said while screening, up to the point the user must decide. */
export interface ScreeningScript {
  caller: {
    number: string;
    numberDisplay: string;
    location: string;
    /** Short label for the heads-up and header ("Unknown number", "Credit card sales"). */
    label: string;
    /** Name used for the call record once known ("Ravi · SwiftDrop Courier"). */
    recordName: string;
    language: LangId;
    hue: number | null;
    initials: string | null;
  };
  tags: ScreeningTag[];
  /** Said before the user is asked (unknown) or the whole brush-off (spam). */
  lines: ScriptLine[];
  /** Unknown callers only: why they called, extra tags and reply options shown to the user. */
  intent: {
    callerName: string;
    org: string | null;
    reason: string;
    html?: string;
    tags: ScreeningTag[];
    replies: { key: string; label: string }[];
  } | null;
}

export type ScreeningAction = 'decline' | 'block';

export interface ScreeningReplyResult {
  /** The assistant relaying the reply, then the caller's answer. */
  lines: ScriptLine[];
  /** How the reply is shown back to the user ("Leave it with security"). */
  label: string;
}

export type ScreeningEnding =
  | { how: 'replied'; label: string }
  | { how: 'declined' }
  | { how: 'blocked' }
  | { how: 'picked_up' }
  | { how: 'spam_blocked' };

export interface ScreeningSessionView {
  kind: ScreeningKind;
  script: ScreeningScript;
  context: ScreeningContext;
  lines: TranscriptLine[];
}

/**
 * The voice-AI brain. A real implementation wraps an LLM + TTS/STT vendor; `MockCallAgent` replays the
 * prototype's scripted conversations. Implementations must be stateless between calls: every method
 * receives what it needs.
 */
export interface LiveTurnResult {
  replyText: string;
  replyTranslation?: string;
  detectedLanguage?: LangId;
  askingGoalIndex?: number | null;
  answeredGoals?: [number, string][];
  done?: boolean;
  optOut?: boolean;
}

export interface DetectedCallbackDraft {
  targetName: string;
  targetPhone: string;
  reason: string;
  scheduledForIso: string;
  language: LangId;
}

export interface BusinessDraftInput {
  businessName?: string;
  category: string;
  city: string;
  targetCustomers: string;
  vibe: string;
}

export interface BusinessDraftResult {
  profile: {
    businessName: string;
    category: string;
    city: string;
    locationNote: string | null;
    workingHours: string | null;
    vibe: string | null;
    targetCustomers: string | null;
    greetingContext: string | null;
    enabled: boolean;
  };
  items: {
    type: FeedItemType;
    title: string;
    content: string;
    priceHint: string | null;
    active: boolean;
    sortOrder: number;
  }[];
}

export interface CallAgentProvider {
  readonly name: string;
  /** Turn the user's goal into the short list of questions shown as "Kavya will ask". */
  plan(input: PlanInput): string[];
  planAsync?(input: PlanInput): Promise<string[]>;
  /** The full scripted conversation for an outbound call. Line 0 should be `task.opening` (ScriptGuard enforces it). */
  outboundScript(task: OutboundTask): ScriptLine[];
  outboundScriptAsync?(task: OutboundTask): Promise<ScriptLine[]>;
  /** The user typed an instruction mid-call; return what to say to work it in. */
  respondToInstruction(session: OutboundSessionView, text: string): InstructionResponse;
  respondToInstructionAsync?(session: OutboundSessionView, text: string): Promise<InstructionResponse>;
  /** Generate the next live turn during a real PSTN phone call when the recipient speaks. */
  nextLiveTurn?(session: OutboundSessionView, callerSpeech: string, pendingInstruction?: string | null): Promise<LiveTurnResult>;
  /** What the assistant says, in the call's language, just before the user joins (take over / pick up). */
  takeoverLine(persona: Persona, lang?: LangId): ScriptLine;
  /** Answer an incoming call: disclosure, find out who and why (unknown) or brush off (spam). */
  screeningScript(kind: ScreeningKind, ctx: ScreeningContext): ScreeningScript;
  /** Relay the user's reply (preset key like 'security', or free text) to the caller. */
  replyLines(session: ScreeningSessionView, reply: { key?: string; text?: string }): ScreeningReplyResult;
  replyLinesAsync?(session: ScreeningSessionView, reply: { key?: string; text?: string }): Promise<ScreeningReplyResult>;
  /** Lines for declining or blocking a screened caller. */
  screeningAction(session: ScreeningSessionView, action: ScreeningAction): ScriptLine[];
  /** Summary, points and follow-ups for the call history. */
  summarise(session: { kind: 'outbound'; view: OutboundSessionView } | { kind: 'screening'; view: ScreeningSessionView; ending: ScreeningEnding }): CallOutcome;
  summariseAsync?(session: { kind: 'outbound'; view: OutboundSessionView } | { kind: 'screening'; view: ScreeningSessionView; ending: ScreeningEnding }): Promise<CallOutcome>;
  /** Detect callback requests from call transcript lines (e.g. "call me at 5 PM"). */
  detectCallbacks?(input: {
    lines: TranscriptLine[];
    summary: string;
    callerName: string;
    callerPhone: string;
    language: LangId;
    now?: Date;
  }): DetectedCallbackDraft[];
  /** Extract 1-2 short suggested contact memory facts from a completed call. */
  extractMemories?(input: {
    lines: TranscriptLine[];
    summary: string;
    points: { label: string; value: string }[];
    contactName: string;
    contactCategory?: ContactCategory;
    existingFacts?: string[];
  }): string[];
  /** Generate a starter Business Profile & Knowledge Feed draft. */
  generateBusinessBrief?(input: BusinessDraftInput): BusinessDraftResult;
}

export type TelephonyEvent =
  | { type: 'ringing' }
  | { type: 'connected' }
  | { type: 'ended'; reason: 'hangup' | 'remote' | 'failed' };

/** A single phone leg. Events arrive in order: ringing → connected → ended (any may be skipped on failure). */
export interface TelephonySession {
  readonly id: string;
  /** True when backed by a real external PSTN call driven by webhooks rather than the in-app script timer. */
  readonly isExternalPstn?: boolean;
  /** The provider runs the conversation itself and reports what was said. */
  readonly endsItself?: boolean;
  onEvent(listener: (e: TelephonyEvent) => void): void;
}

/**
 * The phone network. A real implementation wraps a CPaaS (SIP trunk / programmable voice).
 * `dial()` must only ever be reached through `GuardedTelephony`, which re-checks the task is confirmed.
 */
export interface TelephonyProvider {
  readonly name: string;
  dial(req: { to: string; taskId: string }): Promise<TelephonySession>;
  hangup(sessionId: string): Promise<void>;
  /** Connect the user's phone into the call (take over / pick up). */
  bridgeUser(sessionId: string): Promise<void>;
  /** Pass the user's mid-call instruction to a provider that runs the conversation itself. */
  instruct?(sessionId: string, text: string): Promise<void>;
}
