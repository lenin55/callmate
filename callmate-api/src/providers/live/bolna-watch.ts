/**
 * Follows one live Bolna call by asking about it every couple of seconds: its state, and what has been
 * said so far. Used for calls we place and calls we screen.
 */
import type { FastifyBaseLogger } from 'fastify';
import type { ScriptLine } from '../types';
import { costSummary, getExecution, getLog, isTerminal, linesFromLog, parseTranscript, type BolnaExecution } from './bolna';

export const POLL_MS = 2000;
const MAX_MS = 15 * 60_000;

export interface WatchHandlers {
  onConnected?: () => void;
  /** New finished lines, in order. A line still being spoken is held back until it stops changing. */
  onLines?: (lines: ScriptLine[]) => void;
  /** In-progress tail line while still changing, so the UI renders live speech immediately. */
  onPartial?: (line: ScriptLine) => void;
  /** They hung up. Bolna takes a while longer to finish its record of the call. */
  onHungUp?: () => void;
  /** The call is over. `lines` is everything said; null execution means we lost track of it. */
  onFinished: (execution: BolnaExecution | null, lines: ScriptLine[]) => void | Promise<void>;
}

export function watchCall(cfg: { apiKey: string; log: FastifyBaseLogger }, executionId: string, on: WatchHandlers): { stop: () => void } {
  const startedAt = Date.now();
  let connected = false;
  let hungUp = false;
  let sent = 0;
  let previousTail = '';
  let stopped = false;
  let busy = false;
  const stop = () => { stopped = true; clearInterval(timer); };

  const readLines = async (e: BolnaExecution): Promise<ScriptLine[]> => {
    const fromTranscript = parseTranscript(e.transcript);
    if (fromTranscript.length || isTerminal(e.status)) return fromTranscript;
    return linesFromLog(await getLog(cfg, executionId).catch(() => []));
  };

  const tick = async () => {
    if (busy || stopped) return;
    busy = true;
    try {
      if (Date.now() - startedAt > MAX_MS) {
        cfg.log.warn({ executionId }, 'Bolna call still running after 15 min; giving up on it');
        stop();
        await on.onFinished(null, []);
        return;
      }
      const e = await getExecution(cfg, executionId);
      if (stopped) return;
      if (!connected && ['in-progress', 'call-disconnected', 'completed'].includes(e.status)) {
        connected = true;
        on.onConnected?.();
      }
      if (!hungUp && e.status === 'call-disconnected') {
        hungUp = true;
        on.onHungUp?.();
      }
      const lines = connected ? await readLines(e) : [];
      if (stopped) return;
      if (isTerminal(e.status)) {
        stop();
        cfg.log.info({ executionId, status: e.status, reason: e.termination_reason, seconds: e.conversation_duration, cost: costSummary(e) }, 'Bolna call finished');
        await on.onFinished(e, lines);
        return;
      }
      const tail = lines.length ? `${lines.length}:${lines[lines.length - 1].text}` : '';
      const settled = tail === previousTail ? lines.length : Math.max(0, lines.length - 1);
      previousTail = tail;
      if (settled > sent) {
        on.onLines?.(lines.slice(sent, settled));
        sent = settled;
      }
      if (lines.length > sent) {
        on.onPartial?.(lines[lines.length - 1]);
      }
    } catch (err) {
      // Usually a blip: keep asking until the deadline above.
      cfg.log.warn({ err, executionId }, 'Bolna poll failed');
    } finally {
      busy = false;
    }
  };
  const timer = setInterval(() => void tick(), POLL_MS);
  return { stop };
}
