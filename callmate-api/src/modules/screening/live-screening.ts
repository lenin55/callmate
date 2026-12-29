import type { FastifyBaseLogger } from 'fastify';
import type { Prisma, PrismaClient, ScreeningSession, ScreeningStatus } from '@prisma/client';
import { LANG, type LangId, type LiveEvent } from '@callmate/shared';
import { recordCall } from '../../lib/call-record';
import { screeningDto } from '../../lib/dto';
import { conflict } from '../../lib/errors';
import { LanguageTracker } from '../../lib/lang-detect';
import { runPostCallExtraction } from '../../lib/post-call';
import { guardScript } from '../../lib/script-guard';
import type {
  CallAgentProvider, CallOutcome, ScreeningContext, ScreeningEnding, ScreeningKind, ScreeningScript, ScreeningSessionView, ScriptLine,
} from '../../providers/types';
import { LiveCall } from '../live/live-call';

/**
 * Prototype timing (ms). The heads-up banner auto-opens the screen after 1.9 s and the screen starts
 * talking 0.7 s (unknown) / 0.6 s (spam) after it mounts. The assistant starts when the first live
 * socket attaches, or after the same total delay if nobody is watching (it answers either way).
 */
const T = {
  unknown: { lead: 700, gap: 500, unattended: 1900 + 700 },
  spam: { lead: 600, gap: 450, unattended: 1900 + 600, stamp: 2000 },
  replyEnd: 900, declineEnd: 700, blockEnd: 500,
} as const;

/** The intent as shown to the user (`ScreeningZ.intent`), without the agent-only extras. */
function publicIntent(i: NonNullable<ScreeningScript['intent']>) {
  return { callerName: i.callerName, org: i.org, reason: i.reason, ...(i.html ? { html: i.html } : {}) };
}

/** A real call a provider is answering for us. The app's choices reach it as events. */
export interface RemoteScreening {
  reply(text: string): Promise<void>;
  decline(): Promise<void>;
  block(): Promise<void>;
  /** Ring the user's phone and join them to the caller. */
  pickUp(): Promise<void>;
}

/** The caller's reason is clear enough to show once they have said this much. */
const ENOUGH_WORDS = 4;
const REMOTE_REPLIES = [
  { key: 'later', label: 'Call back after 8 PM' },
  { key: 'busy', label: 'I’m busy, I’ll call back' },
  { key: 'message', label: 'Please send a message' },
];

export interface ScreeningDeps {
  prisma: PrismaClient;
  agent: CallAgentProvider;
  speed: number;
  log: FastifyBaseLogger;
  onCallsChanged: (userId: string) => void;
  onCallbacksChanged?: (userId: string) => void;
  onContactsChanged?: (userId: string) => void;
}

/**
 * Runtime for one incoming call the assistant is screening. Mirrors the prototype's `incoming` and
 * `spam` screens: disclosure, find out why they called, then wait for the user's decision.
 */
export class ScreeningRuntime extends LiveCall {
  private status: ScreeningStatus = 'RINGING';
  private started = false;
  private finished = false;
  private tags: ScreeningScript['tags'];
  private intentReady = false;
  private readonly startedAt = new Date();
  private readonly script0: ScreeningScript;
  private readonly langTracker: LanguageTracker;
  private remoteEnding: ScreeningEnding | null = null;
  private remoteSummary: string | null = null;
  private remoteRecordingUrl: string | null = null;

  constructor(
    private readonly deps: ScreeningDeps,
    readonly row: ScreeningSession,
    readonly kind: ScreeningKind,
    private readonly context: ScreeningContext,
    script: ScreeningScript,
    private readonly contactId: string | null = null,
    private readonly remote: RemoteScreening | null = null,
  ) {
    super(deps.speed, deps.log);
    this.script0 = { ...script, lines: remote ? [] : guardScript(script.lines, context.opening) };
    this.tags = [...script.tags];
    this.langTracker = new LanguageTracker(context.language ?? script.caller.language);
    if (!remote) this.script.after(T[kind].unattended, () => this.begin());
  }

  get activeLanguage(): LangId { return this.langTracker.current; }

  get userId() { return this.row.userId; }
  private get assistant() { return this.context.persona.assistant; }
  private get timing() { return T[this.kind]; }

  protected onAttach(): void {
    if (!this.started && !this.remote) this.script.after(this.timing.lead, () => this.begin());
  }

  protected speakerName(line: ScriptLine): string {
    return line.who === 'cm' ? this.assistant : line.who === 'you' ? 'You' : (line.name ?? 'Caller');
  }

  private async persist(data: Prisma.ScreeningSessionUpdateInput): Promise<ScreeningSession> {
    return this.deps.prisma.screeningSession.update({ where: { id: this.row.id }, data });
  }

  private async setStatus(status: ScreeningStatus, extra: Prisma.ScreeningSessionUpdateInput = {}): Promise<ScreeningSession> {
    this.status = status;
    return this.persist({ status, ...extra });
  }

  private async sayAll(lines: ScriptLine[]): Promise<void> {
    for (const line of lines) {
      this.emit({ type: 'speaker', who: line.who, label: line.who === 'cm' ? `${this.assistant} is speaking` : `${this.speakerName(line)} is speaking` });
      await this.say(line);
      await this.script.wait(this.timing.gap);
    }
  }

  private begin(): void {
    if (this.started || this.finished) return;
    this.started = true;
    this.startClock();
    void (async () => {
      await this.setStatus('SCREENING');
      await this.sayAll(this.script0.lines);
      if (this.kind === 'spam') {
        await this.script.wait(T.spam.stamp);
        await this.finish({ how: 'spam_blocked' });
        return;
      }
      const intent = this.script0.intent;
      if (!intent) return;
      this.tags = [...this.tags, ...intent.tags];
      this.intentReady = true;
      const row = await this.setStatus('AWAITING_USER', { tags: this.tags, intent: publicIntent(intent), replies: intent.replies });
      this.emit({ type: 'speaker', who: null, label: 'Waiting for you' });
      this.emit({ type: 'tags', tags: this.tags });
      this.emit({ type: 'intent', screening: screeningDto(row) });
    })().catch(err => this.log.error({ err, screeningId: this.row.id }, 'screening script failed'));
  }

  /** A provider answered the call. */
  async remoteAnswered(): Promise<void> {
    if (this.started || this.finished) return;
    this.started = true;
    this.startClock();
    await this.setStatus('SCREENING');
  }

  /** In-progress line on a real call, streamed immediately before it settles. */
  hearPartialLine(line: ScriptLine): void {
    if (this.finished) return;
    this.hearPartial(line);
  }

  /** What has been said on a real call. Once the caller has said why they called, the user can decide. */
  async hearLines(lines: ScriptLine[]): Promise<void> {
    if (this.finished) return;
    for (const line of lines) {
      if (line.who === 'them') this.observeCallerLanguage(line.text);
      this.heard(line);
    }
    if (this.intentReady || this.status !== 'SCREENING') return;
    const said = this.callerSaid();
    if (said.split(/\s+/).filter(Boolean).length < ENOUGH_WORDS) return;
    this.script0.intent = {
      callerName: this.script0.caller.label, org: null, reason: said.slice(0, 200),
      tags: [], replies: REMOTE_REPLIES,
    };
    this.intentReady = true;
    const row = await this.setStatus('AWAITING_USER', { tags: this.tags, intent: publicIntent(this.script0.intent), replies: REMOTE_REPLIES });
    this.emit({ type: 'speaker', who: null, label: 'Waiting for you' });
    this.emit({ type: 'tags', tags: this.tags });
    this.emit({ type: 'intent', screening: screeningDto(row) });
  }

  private callerSaid(): string {
    return this.lines.filter(l => l.who === 'them').map(l => l.text).join(' ');
  }

  /** The real call is over, whoever ended it. */
  async remoteFinished(lines: ScriptLine[], summary: string | null, recordingUrl?: string | null): Promise<void> {
    if (this.finished) return;
    this.settle(lines);
    this.remoteSummary = summary;
    this.remoteRecordingUrl = recordingUrl ?? this.remoteRecordingUrl;
    await this.finish(this.remoteEnding ?? { how: 'declined' });
  }

  /** Send the user's choice to the real call, then wait for that call to end. */
  private async remoteAct(ending: ScreeningEnding, act: () => Promise<void>): Promise<void> {
    await act();
    this.remoteEnding = ending;
    await this.setStatus(ending.how === 'picked_up' ? 'USER_ON_CALL' : 'REPLYING');
    if (ending.how === 'picked_up') {
      this.emit({ type: 'sys', text: 'Calling your phone to join you in', icon: 'phone' });
      this.emit({ type: 'speaker', who: 'you', label: 'Answer your phone to join' });
    }
  }

  /** Summaries of simulated calls talk about the sample courier; a real call says what really happened. */
  private remoteOutcome(ending: ScreeningEnding): CallOutcome {
    const { label } = this.script0.caller;
    const reason = this.callerSaid().slice(0, 200) || 'Did not say why';
    const did = this.remoteEnding
      ? { replied: ending.how === 'replied' ? `You replied: “${ending.label}”.` : '', declined: 'You declined.', blocked: 'You blocked this number.', picked_up: 'You took the call.', spam_blocked: 'Blocked as spam.' }[ending.how]
      : 'You were not available, so a message was taken.';
    return {
      summary: [this.remoteSummary?.trim() || `${label} called.`, did].filter(Boolean).join(' '),
      points: [{ label: 'Caller', value: label }, { label: 'Said', value: reason }],
      followUps: ending.how === 'blocked' || ending.how === 'spam_blocked' ? [] : [`Call back ${label}`],
    };
  }

  private view(): ScreeningSessionView {
    return { kind: this.kind, script: this.script0, context: { ...this.context, language: this.activeLanguage }, lines: [...this.lines] };
  }

  /** Switch the active screening language if the caller speaks continuously in another language. */
  observeCallerLanguage(speech: string, detectedLang?: LangId | null): boolean {
    const res = this.langTracker.observe(speech, detectedLang);
    if (res.switched) {
      this.emit({ type: 'language', language: res.language });
      this.emit({ type: 'sys', text: `Switched to ${LANG[res.language].name}`, icon: 'globe' });
    }
    return res.switched;
  }

  private requireAwaiting(): void {
    if (this.finished) throw conflict('CALL_ENDED', 'This call has already ended');
    if (this.status !== 'AWAITING_USER') throw conflict('INVALID_STATE', `Can't do that while the call is ${this.status.toLowerCase().replace('_', ' ')}`);
  }

  async reply(reply: { key?: string; text?: string }): Promise<void> {
    this.requireAwaiting();
    if (this.remote) {
      const text = reply.text?.trim() || REMOTE_REPLIES.find(r => r.key === reply.key)?.label;
      if (!text) throw conflict('INVALID_STATE', 'Choose or type a reply');
      const { remote } = this;
      return this.remoteAct({ how: 'replied', label: text }, () => remote.reply(text));
    }
    const res = this.deps.agent.replyLinesAsync
      ? await this.deps.agent.replyLinesAsync(this.view(), reply)
      : this.deps.agent.replyLines(this.view(), reply);
    await this.setStatus('REPLYING');
    void this.run(async () => {
      await this.sayAll(res.lines);
      this.emit({ type: 'sys', text: 'Call ended', icon: 'check' });
      await this.script.wait(T.replyEnd);
      await this.finish({ how: 'replied', label: res.label });
    });
  }

  async decline(): Promise<void> {
    this.requireAwaiting();
    const { remote } = this;
    if (remote) return this.remoteAct({ how: 'declined' }, () => remote.decline());
    await this.setStatus('REPLYING');
    void this.run(async () => {
      await this.sayAll(this.deps.agent.screeningAction(this.view(), 'decline'));
      await this.script.wait(T.declineEnd);
      await this.finish({ how: 'declined' });
    });
  }

  async block(): Promise<void> {
    this.requireAwaiting();
    const { remote } = this;
    if (remote) return this.remoteAct({ how: 'blocked' }, () => remote.block());
    await this.setStatus('REPLYING');
    void this.run(async () => {
      await this.sayAll(this.deps.agent.screeningAction(this.view(), 'block'));
      await this.script.wait(T.blockEnd);
      await this.finish({ how: 'blocked' });
    });
  }

  async pickUp(): Promise<void> {
    this.requireAwaiting();
    const { remote } = this;
    if (remote) return this.remoteAct({ how: 'picked_up' }, () => remote.pickUp());
    await this.setStatus('REPLYING');
    void this.run(async () => {
      await this.sayAll([this.deps.agent.takeoverLine(this.context.persona, this.activeLanguage)]);
      await this.setStatus('USER_ON_CALL');
      const caller = this.script0.intent?.callerName ?? 'the caller';
      this.emit({ type: 'status', status: 'CONNECTED', label: `On the call with ${caller}` });
      this.emit({ type: 'sys', text: `You’re on the call with ${caller}`, icon: 'phone' });
      this.emit({ type: 'speaker', who: 'you', label: 'You’re on the call' });
    });
  }

  /** Hang up after picking up. */
  async end(): Promise<void> {
    if (this.finished) throw conflict('CALL_ENDED', 'This call has already ended');
    if (this.status !== 'USER_ON_CALL') throw conflict('INVALID_STATE', 'Pick up the call before ending it');
    if (this.remote) throw conflict('INVALID_STATE', 'Hang up on your phone to end this call');
    await this.finish({ how: 'picked_up' });
  }

  private run(fn: () => Promise<void>): Promise<void> {
    return fn().catch(err => this.log.error({ err, screeningId: this.row.id }, 'screening action failed'));
  }

  private async finish(ending: ScreeningEnding): Promise<void> {
    if (this.finished) return;
    this.finished = true;
    this.stopTimers();
    const { prisma } = this.deps;
    const caller = this.script0.caller;
    const outcome = this.remote ? this.remoteOutcome(ending) : this.deps.agent.summarise({ kind: 'screening', view: this.view(), ending });
    const asSpam = ending.how === 'blocked' || ending.how === 'spam_blocked';
    const registry = this.context.registry;
    const category = ending.how === 'spam_blocked' ? (registry?.category ?? 'other') : 'other';

    let callId: string | null = null;
    try {
      callId = await recordCall(prisma, {
        userId: this.row.userId, kind: asSpam ? 'spam' : 'in',
        name: asSpam ? caller.numberDisplay : caller.recordName,
        number: caller.number, numberDisplay: caller.numberDisplay,
        contactId: asSpam ? null : this.contactId,
        hue: asSpam ? null : caller.hue, initials: asSpam ? null : caller.initials,
        startedAt: this.startedAt, durationSec: this.elapsedSec, language: this.activeLanguage,
        outcome, lines: this.lines, recordingUrl: this.remoteRecordingUrl,
        spam: asSpam ? { category, reports: registry?.reports ?? 0 } : null,
      });
      if (asSpam) {
        await prisma.block.upsert({ where: { userId_number: { userId: this.row.userId, number: caller.number } }, update: {}, create: { userId: this.row.userId, number: caller.number } });
        await prisma.spamBlockEvent.create({ data: { userId: this.row.userId, number: caller.number, category, callId } });
      }
      if (ending.how === 'blocked') {
        await prisma.spamReport.create({ data: { userId: this.row.userId, number: caller.number, category, callId, note: 'Blocked during screening' } });
      }
      await this.setStatus('ENDED', { callId, endedAt: new Date() });
      if (!asSpam) {
        await runPostCallExtraction({
          prisma,
          agent: this.deps.agent,
          log: this.deps.log,
          userId: this.row.userId,
          callId,
          kind: 'in',
          answered: true,
          contactId: this.contactId,
          callerName: this.script0.intent?.callerName ?? caller.recordName,
          callerPhone: caller.number,
          language: this.activeLanguage,
          lines: this.lines,
          outcome,
          onCallbacksChanged: this.deps.onCallbacksChanged,
          onContactsChanged: this.deps.onContactsChanged,
        });
      }
      this.deps.onCallsChanged(this.row.userId);
    } catch (err) {
      this.log.error({ err, screeningId: this.row.id }, 'failed to persist screened call');
      this.emit({ type: 'error', code: 'PERSIST_FAILED', message: 'The call ended but its summary could not be saved' });
    }
    this.status = 'ENDED';
    const reason = ending.how;
    this.ended = ending.how === 'blocked'
      ? { type: 'ended', reason, callId, next: 'home', toast: 'Number blocked and reported' }
      : ending.how === 'spam_blocked'
        ? { type: 'ended', reason, callId, next: 'home', toast: 'Spam call blocked' }
        : { type: 'ended', reason, callId, next: 'detail' };
    this.emit(this.ended);
  }

  abort(): void {
    super.abort();
    this.finished = true;
  }

  protected snapshotHead(): Extract<LiveEvent, { type: 'snapshot' }> {
    return { type: 'snapshot', status: this.status, lines: [...this.lines], goals: [], elapsedSec: this.elapsedSec, listening: true, tookOver: this.status === 'USER_ON_CALL', language: this.activeLanguage, realCall: Boolean(this.remote) };
  }

  protected replayExtras(): LiveEvent[] {
    if (!this.intentReady) return [];
    const intent = this.script0.intent!;
    return [
      { type: 'tags', tags: this.tags },
      {
        type: 'intent',
        screening: {
          ...screeningDto({
            ...this.row, status: this.status, tags: this.tags, replies: intent.replies,
            intent: publicIntent(intent),
          }),
          language: this.activeLanguage,
        },
      },
    ];
  }
}
