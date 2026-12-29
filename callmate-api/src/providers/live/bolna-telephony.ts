/**
 * Telephony through Bolna, which also supplies the voice agent: it dials, listens, thinks and speaks.
 * Our own `CallAgentProvider` does not run these calls. The app steers them with events: take over, an
 * instruction, or end the call.
 */
import { randomUUID } from 'node:crypto';
import type { FastifyBaseLogger } from 'fastify';
import { voiceInfo, type LangId, type VoiceId } from '@callmate/shared';
import { conflict } from '../../lib/errors';
import type { ScriptLine, TelephonyEvent, TelephonyProvider, TelephonySession } from '../types';
import { isFailure, makeCall, sendEvent, stopCall, type BolnaConfig, type BolnaExecution } from './bolna';
import { BOLNA_EVENT } from './bolna-agent';
import { watchCall } from './bolna-watch';

export interface BolnaCallRequest { variables: Record<string, string>; language: LangId; voice?: VoiceId }

export interface BolnaTelephonyOptions extends BolnaConfig {
  log: FastifyBaseLogger;
  contextFor: (taskId: string) => BolnaCallRequest | undefined;
  onLines?: (taskId: string, lines: ScriptLine[]) => void;
  onPartial?: (taskId: string, line: ScriptLine) => void;
  /** The other side is gone; `onFinished` follows once Bolna's record is complete. */
  onHungUp?: (taskId: string) => void;
  onFinished?: (taskId: string, execution: BolnaExecution, lines: ScriptLine[]) => void | Promise<void>;
}

class BolnaLeg implements TelephonySession {
  readonly id = randomUUID();
  /** Bolna holds the conversation, so the session must not play its own script. */
  readonly isExternalPstn = true;
  readonly endsItself = true;
  executionId = '';
  connected = false;
  ended = false;
  canTransfer = false;
  /** Ended by the user while still ringing, when Bolna can no longer cancel it. */
  hangUpOnAnswer = false;
  stopWatching: () => void = () => {};
  private listeners: ((e: TelephonyEvent) => void)[] = [];

  constructor(readonly taskId: string) {}

  onEvent(listener: (e: TelephonyEvent) => void): void { this.listeners.push(listener); }

  emit(e: TelephonyEvent): void {
    if (this.ended) return;
    if (e.type === 'ended') this.ended = true;
    for (const l of this.listeners) l(e);
  }
}

export class BolnaTelephonyProvider implements TelephonyProvider {
  readonly name = 'bolna';
  private readonly legs = new Map<string, BolnaLeg>();

  constructor(private readonly cfg: BolnaTelephonyOptions) {}

  async dial(req: { to: string; taskId: string }): Promise<TelephonySession> {
    const call = this.cfg.contextFor(req.taskId);
    if (!call) throw new Error(`No Bolna call context for task ${req.taskId}`);
    const leg = new BolnaLeg(req.taskId);
    leg.canTransfer = Boolean(call.variables.transfer_number);
    const { executionId } = await makeCall(this.cfg, {
      to: req.to, userData: call.variables, language: call.language, gender: voiceInfo(call.voice).gender,
    });
    leg.executionId = executionId;
    this.legs.set(leg.id, leg);
    this.cfg.log.info({ taskId: req.taskId, executionId }, 'Bolna call queued');
    // The caller starts listening after this returns.
    setImmediate(() => leg.emit({ type: 'ringing' }));
    leg.stopWatching = watchCall(this.cfg, executionId, {
      onConnected: () => {
        leg.connected = true;
        if (leg.hangUpOnAnswer) void this.endLive(leg);
        else leg.emit({ type: 'connected' });
      },
      onLines: lines => this.cfg.onLines?.(leg.taskId, lines),
      onPartial: line => this.cfg.onPartial?.(leg.taskId, line),
      onHungUp: () => this.cfg.onHungUp?.(leg.taskId),
      onFinished: async (execution, lines) => {
        if (execution) await this.cfg.onFinished?.(leg.taskId, execution, lines);
        leg.emit({ type: 'ended', reason: !execution || isFailure(execution.status) ? 'failed' : 'remote' });
        this.legs.delete(leg.id);
      },
    }).stop;
    return leg;
  }

  /** Before it is answered Bolna can cancel the call; after that the agent says goodbye and hangs up. */
  async hangup(sessionId: string): Promise<void> {
    const leg = this.legs.get(sessionId);
    if (!leg) return;
    // Once the call is over there is nothing to end, and Bolna has already been told.
    if (leg.ended) return;
    if (leg.connected) await this.endLive(leg);
    else {
      try {
        await stopCall(this.cfg, leg.executionId);
        leg.stopWatching();
        this.legs.delete(leg.id);
      } catch {
        // Too late to cancel: it is ringing. Keep watching so it ends the moment someone answers.
        leg.hangUpOnAnswer = true;
      }
    }
    leg.emit({ type: 'ended', reason: 'hangup' });
  }

  /** Keeps watching: the transcript, summary and cost only exist once Bolna has closed the call. */
  private async endLive(leg: BolnaLeg): Promise<void> {
    try {
      await sendEvent(this.cfg, leg.executionId, BOLNA_EVENT.endCall);
    } catch (err) {
      this.cfg.log.warn({ err, taskId: leg.taskId }, 'Bolna did not accept end_call event; trying /stop');
      await stopCall(this.cfg, leg.executionId).catch(() => {});
    }
  }

  async bridgeUser(sessionId: string): Promise<void> {
    const leg = this.live(sessionId);
    if (!leg.canTransfer) throw conflict('NO_PHONE', 'Add your phone number to take over calls');
    await sendEvent(this.cfg, leg.executionId, BOLNA_EVENT.takeOver);
  }

  async instruct(sessionId: string, text: string): Promise<void> {
    await sendEvent(this.cfg, this.live(sessionId).executionId, BOLNA_EVENT.instruction, { instruction: text });
  }

  private live(sessionId: string): BolnaLeg {
    const leg = this.legs.get(sessionId);
    if (!leg || leg.ended) throw conflict('CALL_ENDED', 'This call has already ended');
    return leg;
  }

  shutdown(): void {
    for (const leg of this.legs.values()) leg.stopWatching();
    this.legs.clear();
  }
}
