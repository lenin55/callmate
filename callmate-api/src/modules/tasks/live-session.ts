import type { FastifyBaseLogger } from 'fastify';
import type { PrismaClient, SavedContact, TaskStatus } from '@prisma/client';
import { fmtClock, formatPhone, LANG, toneForContact, type GoalState, type LangId, type LiveEvent } from '@callmate/shared';
import { recordCall } from '../../lib/call-record';
import { callVariables, type BolnaExecution } from '../../providers/live/bolna';
import type { BolnaCallRequest } from '../../providers/live/bolna-telephony';
import { conflict } from '../../lib/errors';
import { LanguageTracker } from '../../lib/lang-detect';
import { runPostCallExtraction } from '../../lib/post-call';
import { guardScript } from '../../lib/script-guard';
import { Timeline } from '../../lib/timeline';
import type {
  CallAgentProvider, CallOutcome, LiveTurnResult, OutboundSessionView, OutboundTask, ScriptLine, TelephonyProvider, TelephonySession,
} from '../../providers/types';
import { LiveCall } from '../live/live-call';

/** Prototype timing (ms) for the live call screen. */
const T = { firstLineAfterConnect: 500, betweenLines: 650, wrapup: 1500, record: 8_000 } as const;

export interface OutboundDeps {
  prisma: PrismaClient;
  agent: CallAgentProvider;
  telephony: TelephonyProvider;
  speed: number;
  log: FastifyBaseLogger;
  onCallsChanged: (userId: string) => void;
  onCallbacksChanged?: (userId: string) => void;
  onContactsChanged?: (userId: string) => void;
}

export interface OutboundInit {
  taskId: string;
  userId: string;
  contact: SavedContact;
  task: OutboundTask;
  listening: boolean;
  callbackId?: string;
  /** The user's own phone, rung when they take over a real call. */
  userPhone?: string | null;
}

/**
 * Runtime for one confirmed outbound call. Drives the telephony leg and the agent's script, publishes
 * `LiveEvent`s with the prototype's timing, and persists the call when it ends. Lives in memory, keyed
 * by task id, so a client can disconnect and reconnect (it gets a snapshot) without affecting the call.
 */
export class OutboundSession extends LiveCall {
  private status: TaskStatus = 'CONFIRMED';
  private readonly goals: GoalState[];
  private readonly results: (string | undefined)[] = [];
  private scriptLines: ScriptLine[];
  private cursor = -1;
  private connected = false;
  private tookOver = false;
  private finished = false;
  private listening: boolean;
  private leg: TelephonySession | null = null;
  private readonly startedAt = new Date();
  private statusWrites: Promise<unknown> = Promise.resolve();
  private readonly finishing: Timeline;
  private pendingInstruction: string | null = null;
  private pstnOpeningHandled = false;
  /** The provider's own summary of a call it ran. */
  private providerSummary: string | null = null;
  private providerDurationSec: number | null = null;
  private recordingUrl: string | null = null;
  /** Set while `finish` waits for the provider's record of a call the user ended. */
  private recordArrived: (() => void) | null = null;
  private hungUp = false;
  private interactiveMode = false;
  private readonly langTracker: LanguageTracker;

  constructor(private readonly deps: OutboundDeps, readonly init: OutboundInit) {
    super(deps.speed, deps.log);
    this.listening = init.listening;
    this.langTracker = new LanguageTracker(init.task.language);
    this.goals = init.task.plan.map((label, index) => ({ index, label, state: 'pending' }));
    this.scriptLines = guardScript(deps.agent.outboundScript(init.task), init.task.opening);
    this.finishing = new Timeline(deps.speed);
  }

  get userId() { return this.init.userId; }
  get activeLanguage(): LangId { return this.langTracker.current; }
  get taskStatus(): TaskStatus { return this.status; }
  private get assistant() { return this.init.task.persona.assistant; }

  /** Dial. Throws (and marks the task FAILED) if the guarded telephony refuses. */
  async start(): Promise<void> {
    try {
      this.leg = await this.deps.telephony.dial({ to: this.init.contact.phone, taskId: this.init.taskId });
    } catch (err) {
      this.setStatus('FAILED');
      await this.statusWrites;
      throw err;
    }
    this.setStatus('DIALLING');
    this.leg.onEvent(e => {
      if (e.type === 'ringing') this.onRinging();
      else if (e.type === 'connected') this.onConnected();
      else if (e.type === 'ended' && e.reason !== 'hangup') void this.finish('user');
    });
  }

  private setStatus(s: TaskStatus): void {
    this.status = s;
    const id = this.init.taskId;
    this.statusWrites = this.statusWrites
      .then(() => this.deps.prisma.callTask.update({ where: { id }, data: { status: s } }))
      .catch(err => this.log.error({ err, taskId: id }, 'task status write failed'));
  }

  private onRinging(): void {
    if (this.finished) return;
    this.setStatus('RINGING');
    this.emit({ type: 'status', status: 'RINGING', label: 'Ringing…' });
  }

  private onConnected(): void {
    if (this.finished || this.connected) return;
    this.connected = true;
    this.setStatus('IN_PROGRESS');
    this.emit({ type: 'status', status: 'CONNECTED', label: fmtClock(0) });
    this.startClock();
    this.emit({ type: 'sys', text: `Connected · ${this.assistant} says it’s an AI first`, icon: 'phone' });
    // When backed by an external PSTN call (Twilio / Bolna), the external side drives the conversation.
    if (this.leg?.isExternalPstn) {
      this.emit({ type: 'speaker', who: 'cm', label: `${this.assistant} is speaking` });
      if (this.leg.endsItself && this.pendingInstruction) {
        const queued = this.pendingInstruction;
        this.pendingInstruction = null;
        this.script.after(600, () => {
          void this.deps.telephony.instruct?.(this.leg!.id, queued).catch(err => {
            this.log.warn({ err, taskId: this.init.taskId }, 'queued instruction did not reach the call');
          });
        });
      }
      return;
    }
    this.script.after(T.firstLineAfterConnect, () => void this.runScript());
  }

  private async runScript(): Promise<void> {
    if (this.deps.agent.outboundScriptAsync) {
      const generated = await this.deps.agent.outboundScriptAsync(this.init.task).catch(() => null);
      if (generated && !this.finished) {
        this.scriptLines = guardScript(generated, this.init.task.opening);
      }
    }
    while (!this.interactiveMode && this.cursor + 1 < this.scriptLines.length) {
      this.cursor++;
      await this.sayScriptLine(this.scriptLines[this.cursor]);
      if (this.interactiveMode) return;
      await this.script.wait(T.betweenLines);
    }
    if (!this.interactiveMode) await this.finish('done');
  }

  /**
   * Called when the user speaks via the in-app microphone (Option 1 live voice test).
   * Pauses the scripted auto-replay and switches to live Sarvam/Gemini turn-taking.
   */
  async speakAsCaller(callerSpeech: string, detectedLanguage?: LangId): Promise<LiveTurnResult> {
    this.assertLive();
    if (!this.connected) throw conflict('NOT_CONNECTED', 'Wait for the call to connect before speaking');
    // It stands in for the other person, so on a real call it would invent what they said.
    if (this.leg?.endsItself) throw conflict('REAL_CALL', 'The other person is speaking for themselves on this call');
    this.interactiveMode = true;
    this.interrupt();
    // Ensure the mandatory opening disclosure is always recorded as Line 0 first.
    if (this.lines.length === 0 && this.scriptLines[0]) {
      await this.sayScriptLine(this.scriptLines[0]);
    }
    const turn = await this.handlePstnCallerSpeech(callerSpeech, true, detectedLanguage);
    if (turn.done) {
      await this.script.wait(T.betweenLines);
      await this.finish('done');
    }
    return turn;
  }

  /** What a Bolna agent needs to make this call. */
  bolnaCall(): BolnaCallRequest {
    const { task, contact, userPhone } = this.init;
    const tone = toneForContact(contact.name, contact.tag, { category: contact.category, tone: contact.tone });
    const brief = task.businessBrief;
    const businessContext = brief
      ? `Business (${brief.businessName}, ${brief.category} in ${brief.city}${brief.workingHours ? `, hours ${brief.workingHours}` : ''}): ${brief.items.slice(0, 4).map(i => `${i.title}: ${i.content}`).join('; ')}`
      : null;
    return {
      language: task.language,
      voice: task.persona.voice,
      variables: callVariables({
        openingText: task.opening.text, goal: task.goal, plan: task.plan, contactName: contact.name,
        userName: task.persona.userName, assistantName: this.assistant, language: task.language, userPhone,
        tone, memories: task.contact.memories, businessContext,
      }),
    };
  }

  /** In-progress line on a call Bolna is running, streamed immediately before it settles. */
  hearPartialLine(line: ScriptLine): void {
    if (this.finished) return;
    if (!this.lines.length && line.who === 'cm') this.checkDisclosure(line);
    this.hearPartial(line);
    this.emit({
      type: 'speaker',
      who: line.who,
      label: line.who === 'cm' ? `${this.assistant} is speaking` : `${this.init.contact.name} is speaking`,
    });
  }

  /** Lines said on a call Bolna is running, as they happen. */
  hearLines(lines: ScriptLine[]): void {
    if (this.finished) return;
    for (const line of lines) {
      if (!this.lines.length) this.checkDisclosure(line);
      if (line.who === 'them') this.applyObservedLanguage(line.text);
      this.heard(line);
    }
    const last = lines[lines.length - 1];
    if (last) this.emit({ type: 'speaker', who: last.who === 'cm' ? 'them' : 'cm', label: 'Listening…' });
  }

  /** Bolna speaks the opening, so all we can do is notice when it did not. Never logs what was said. */
  private checkDisclosure(first: ScriptLine): void {
    const plain = (t: string) => t.replace(/[^\p{L}\p{M}\p{N}]+/gu, '').toLowerCase();
    const opening = plain(this.init.task.opening.text);
    const said = plain(first.text);
    if (first.who === 'cm' && (said.startsWith(opening) || opening.startsWith(said))) return;
    this.log.error({ taskId: this.init.taskId }, 'COMPLIANCE: a Bolna call did not start with the locked opening');
  }

  /** Bolna's record of a finished call: its transcript and summary become the user's. */
  async absorbBolnaExecution(execution: BolnaExecution, lines: ScriptLine[]): Promise<void> {
    if (this.finished && !this.recordArrived) return;
    if (!this.lines.length && lines[0]) this.checkDisclosure(lines[0]);
    this.settle(lines);
    this.providerSummary = execution.summary?.trim() ?? '';
    if (typeof execution.conversation_duration === 'number' && execution.conversation_duration > 0) {
      this.providerDurationSec = Math.round(execution.conversation_duration);
    }
    this.recordingUrl = execution.telephony_data?.recording_url ?? this.recordingUrl;
    if (execution.status === 'completed') this.connected = true;
    if (this.recordArrived) return this.recordArrived();
    await this.finish(execution.status === 'completed' && !this.tookOver ? 'done' : 'user');
  }

  /** They hung up: say so now, while the provider is still writing up the call. */
  noteHungUp(): void {
    if (this.finished || this.hungUp) return;
    this.hungUp = true;
    this.stopTimers();
    this.emit({ type: 'speaker', who: null, label: 'Call ended' });
    this.emit({ type: 'wrapup', label: 'Writing your summary' });
  }

  /** Called by the Twilio /voice webhook when the recipient answers a real PSTN call. */
  async handlePstnConnected(): Promise<string> {
    if (!this.connected) this.onConnected();
    if (this.pstnOpeningHandled) return this.init.task.opening.text;
    this.pstnOpeningHandled = true;
    const openingLine = this.scriptLines[0];
    void this.sayScriptLine(openingLine);
    return openingLine.text;
  }

  private applyObservedLanguage(callerSpeech: string, hint?: LangId | null): LangId | null {
    const obs = this.langTracker.observe(callerSpeech, hint);
    if (obs.switched) {
      this.emit({ type: 'language', language: obs.language });
      this.emit({ type: 'sys', text: `Switched to ${LANG[obs.language].name} (${LANG[obs.language].native})`, icon: 'globe' });
    }
    return obs.resolved;
  }

  /** Called by the Twilio /turn webhook or in-app mic each time the recipient speaks. */
  async handlePstnCallerSpeech(callerSpeech: string, awaitReply = false, detectedLanguage?: LangId): Promise<LiveTurnResult> {
    await this.sayScriptLine({ who: 'them', text: callerSpeech });
    const resolvedPre = this.applyObservedLanguage(callerSpeech, detectedLanguage);
    const instruction = this.pendingInstruction;
    this.pendingInstruction = null;

    const turn: LiveTurnResult = this.deps.agent.nextLiveTurn
      ? await this.deps.agent.nextLiveTurn(this.view('user'), callerSpeech, instruction)
      : { replyText: `Thank you! I'll let ${this.init.task.persona.userName} know.`, done: true };

    if (!resolvedPre && turn.detectedLanguage) {
      this.applyObservedLanguage(callerSpeech, turn.detectedLanguage);
    }

    for (const [index, result] of turn.answeredGoals ?? []) {
      this.results[index] = result;
      if (this.goals[index]) Object.assign(this.goals[index], { state: 'done', result });
      this.emit({ type: 'goal', index, state: 'done', result });
    }
    if (turn.askingGoalIndex != null && this.goals[turn.askingGoalIndex]) {
      this.goals[turn.askingGoalIndex].state = 'asking';
      this.emit({ type: 'goal', index: turn.askingGoalIndex, state: 'asking' });
    }
    const sayPromise = this.sayScriptLine({
      who: 'cm',
      text: turn.replyText,
      ...(turn.replyTranslation ? { tr: turn.replyTranslation } : {}),
    });
    if (awaitReply) await sayPromise;
    else void sayPromise;
    return turn;
  }

  private async sayScriptLine(line: ScriptLine): Promise<void> {
    if (line.ask != null && this.goals[line.ask]) {
      this.goals[line.ask].state = 'asking';
      this.emit({ type: 'goal', index: line.ask, state: 'asking' });
    }
    this.emit({ type: 'speaker', who: line.who, label: line.who === 'cm' ? `${this.assistant} is speaking` : `${this.init.contact.name} is speaking` });
    await this.say(line);
    for (const [index, result] of line.goals ?? []) {
      this.results[index] = result;
      if (this.goals[index]) Object.assign(this.goals[index], { state: 'done', result });
      this.emit({ type: 'goal', index, state: 'done', result });
    }
    this.emit({ type: 'speaker', who: null, label: 'Listening…' });
  }

  protected speakerName(line: ScriptLine): string {
    if (line.who === 'cm') return this.assistant;
    if (line.who === 'you') return 'You';
    return this.init.contact.name;
  }

  private view(ending: OutboundSessionView['ending']): OutboundSessionView {
    return {
      task: { ...this.init.task, language: this.activeLanguage },
      results: [...this.results], lines: [...this.lines], connected: this.connected, tookOver: this.tookOver, ending,
    };
  }

  private assertLive(): void {
    if (this.finished) throw conflict('CALL_ENDED', 'This call has already ended');
  }

  /** "You → Kavya: …", then the agent works the instruction into the rest of the script. */
  instruct(text: string): void {
    this.assertLive();
    this.emit({ type: 'sys', text: `You → ${this.assistant}: ${text}`, tone: 'you', icon: 'msg' });
    if (this.tookOver) return;
    if (this.leg?.endsItself) {
      if (!this.connected) {
        this.pendingInstruction = text;
        return;
      }
      void this.deps.telephony.instruct?.(this.leg.id, text).catch(err => {
        this.log.warn({ err, taskId: this.init.taskId }, 'instruction did not reach the call');
        this.emit({ type: 'sys', text: 'That could not be passed on to the call', icon: 'alert' });
      });
      return;
    }
    if (this.leg?.isExternalPstn) {
      this.pendingInstruction = text;
      return;
    }
    const apply = (res: { lines: ScriptLine[]; replaceRest?: boolean }) => {
      // Never before line 0: the disclosure always goes first.
      const at = Math.max(this.cursor + 1, 1);
      if (res.replaceRest) this.scriptLines = [...this.scriptLines.slice(0, at), ...res.lines];
      else this.scriptLines.splice(at, 0, ...res.lines);
    };
    if (this.deps.agent.respondToInstructionAsync) {
      void this.deps.agent.respondToInstructionAsync(this.view('user'), text).then(apply, () => apply(this.deps.agent.respondToInstruction(this.view('user'), text)));
    } else {
      apply(this.deps.agent.respondToInstruction(this.view('user'), text));
    }
  }

  setListening(on: boolean): void {
    this.assertLive();
    this.listening = on;
  }

  /** The agent says "One moment, connecting you to …", goes quiet and keeps taking notes. */
  async takeOver(): Promise<void> {
    this.assertLive();
    if (!this.connected) throw conflict('NOT_CONNECTED', 'The call has not been answered yet');
    if (this.tookOver) throw conflict('ALREADY_TAKEN_OVER', 'You are already on this call');
    // A real call can refuse (no phone number, already over): nothing changes until it agrees.
    if (this.leg?.endsItself) {
      await this.deps.telephony.bridgeUser(this.leg.id);
      this.tookOver = true;
      await this.deps.prisma.callTask.update({ where: { id: this.init.taskId }, data: { tookOver: true } });
      this.emit({ type: 'sys', text: 'Calling your phone to join you in', tone: 'you', icon: 'join' });
      this.emit({ type: 'speaker', who: 'you', label: 'Answer your phone to join' });
      return;
    }
    this.interrupt();
    this.tookOver = true;
    await this.deps.prisma.callTask.update({ where: { id: this.init.taskId }, data: { tookOver: true } });
    if (this.leg) await this.deps.telephony.bridgeUser(this.leg.id);
    this.emit({ type: 'speaker', who: 'cm', label: `${this.assistant} is speaking` });
    void this.say(this.deps.agent.takeoverLine(this.init.task.persona, this.activeLanguage)).then(() => {
      this.emit({ type: 'sys', text: `You joined the call · ${this.assistant} is listening`, tone: 'you', icon: 'join' });
      this.emit({ type: 'speaker', who: 'you', label: 'You’re on the call' });
    });
  }

  /** End the call now (user pressed End, or cancelled while ringing). */
  async end(): Promise<void> {
    this.assertLive();
    // Already over: the record on its way finishes it properly.
    if (this.hungUp) return;
    await this.finish('user');
  }

  private providerOutcome(ending: OutboundSessionView['ending'], summary: string): CallOutcome {
    const own = this.deps.agent.summarise({ kind: 'outbound', view: this.view(ending) });
    const optOut = own.optOut || /\b(not|never|don'?t)\b[^.]{0,30}\bcall(ed|ing)?\b[^.]{0,20}\bagain\b|do not call/i.test(summary);
    return { ...own, optOut, ...(summary ? { summary } : {}) };
  }

  /** The goodbye is still being said, and then Bolna writes up the call. */
  private async waitForRecord(): Promise<void> {
    const record = new Promise<void>(resolve => { this.recordArrived = resolve; });
    await Promise.race([record, this.finishing.wait(T.record)]);
    this.recordArrived = null;
  }

  private async finish(how: 'done' | 'user'): Promise<void> {
    if (this.finished) return;
    this.finished = true;
    this.interrupt();
    this.stopTimers();
    if (this.leg) await this.deps.telephony.hangup(this.leg.id).catch(err => this.log.warn({ err }, 'hangup failed'));

    const ending: OutboundSessionView['ending'] = how === 'done' ? 'done' : this.connected ? 'user' : 'cancelled';
    const reason = how === 'done' ? 'done' : this.tookOver ? 'takeover' : this.connected ? 'user' : 'cancelled';
    this.emit({ type: 'speaker', who: null, label: 'Call ended' });
    this.emit({ type: 'status', status: 'ENDED', label: this.connected ? `Ended · ${fmtClock(this.elapsedSec)}` : 'Cancelled' });
    this.wrappingUp = true;
    this.emit({ type: 'wrapup', label: this.connected ? 'Writing your summary' : 'Cancelling call' });
    if (this.leg?.endsItself && this.connected && this.providerSummary === null) await this.waitForRecord();

    const outcome = this.providerSummary !== null
      ? this.providerOutcome(ending, this.providerSummary)
      : this.deps.agent.summariseAsync
      ? await this.deps.agent.summariseAsync({ kind: 'outbound', view: this.view(ending) })
      : this.deps.agent.summarise({ kind: 'outbound', view: this.view(ending) });
    await this.finishing.wait(T.wrapup);

    let callId: string | null = null;
    try {
      const c = this.init.contact;
      callId = await recordCall(this.deps.prisma, {
        userId: this.init.userId, kind: 'out', name: c.name, number: c.phone, numberDisplay: formatPhone(c.phone),
        contactId: c.id, hue: c.hue, initials: c.initials, startedAt: this.startedAt,
        durationSec: Math.max(this.elapsedSec, this.providerDurationSec ?? 0),
        language: this.activeLanguage, outcome, lines: this.lines, answered: this.connected, recordingUrl: this.recordingUrl,
      });
      if (outcome.optOut) {
        await this.deps.prisma.optOut.upsert({ where: { number: c.phone }, update: {}, create: { number: c.phone, reason: 'Asked not to be called again', sourceCallId: callId } });
      }
      const final: TaskStatus = ending === 'done' ? 'COMPLETED' : ending === 'user' ? 'ENDED' : 'CANCELLED';
      this.status = final;
      await this.statusWrites;
      await this.deps.prisma.callTask.update({ where: { id: this.init.taskId }, data: { status: final, callId } });
      if (this.init.callbackId) {
        const existingCb = await this.deps.prisma.callback.findUnique({ where: { id: this.init.callbackId } });
        if (existingCb) {
          const rp = (existingCb.retryPolicy ?? {}) as { maxRetries?: number; intervalMinutes?: number; attempts?: number };
          const missed = !this.connected;
          await this.deps.prisma.callback.update({
            where: { id: existingCb.id },
            data: {
              status: missed ? 'MISSED' : 'COMPLETED',
              resultCallId: callId,
              retryPolicy: {
                maxRetries: rp.maxRetries ?? 2,
                intervalMinutes: rp.intervalMinutes ?? 15,
                attempts: (rp.attempts ?? 0) + 1,
              },
            },
          });
          this.deps.onCallbacksChanged?.(this.init.userId);
        }
      }
      await runPostCallExtraction({
        prisma: this.deps.prisma,
        agent: this.deps.agent,
        log: this.deps.log,
        userId: this.init.userId,
        callId,
        kind: 'out',
        answered: this.connected,
        contactId: c.id,
        callerName: c.name,
        callerPhone: c.phone,
        language: this.activeLanguage,
        lines: this.lines,
        outcome,
        onCallbacksChanged: this.deps.onCallbacksChanged,
        onContactsChanged: this.deps.onContactsChanged,
      });
      this.deps.onCallsChanged(this.init.userId);
    } catch (err) {
      this.log.error({ err, taskId: this.init.taskId }, 'failed to persist outbound call');
      this.status = 'FAILED';
      this.emit({ type: 'error', code: 'PERSIST_FAILED', message: 'The call ended but its summary could not be saved' });
    }
    this.wrappingUp = false;
    this.ended = { type: 'ended', reason, callId, next: 'home' };
    this.emit(this.ended);
  }

  abort(): void {
    super.abort();
    this.finishing.clear();
    this.finished = true;
  }

  protected replayExtras(): LiveEvent[] {
    if (!this.connected || this.ended) return [];
    const extras: LiveEvent[] = [{ type: 'status', status: 'CONNECTED', label: fmtClock(this.elapsedSec) }];
    if (this.lines.length === 0 && !this.current) {
      extras.push({ type: 'sys', text: `Connected · ${this.assistant} says it’s an AI first`, icon: 'phone' });
    }
    return extras;
  }

  protected snapshotHead(): Extract<LiveEvent, { type: 'snapshot' }> {
    return {
      type: 'snapshot', status: this.status, lines: [...this.lines], goals: this.goals.map(g => ({ ...g })),
      elapsedSec: this.elapsedSec, listening: this.listening, tookOver: this.tookOver, language: this.activeLanguage,
      realCall: Boolean(this.leg?.isExternalPstn),
    };
  }
}
