import type { FastifyBaseLogger } from 'fastify';
import { motion, streamParts, type LiveEvent, type TranscriptLine, type Who } from '@callmate/shared';
import { EventHub } from '../../lib/hub';
import { Timeline } from '../../lib/timeline';
import type { ScriptLine } from '../../providers/types';

interface PartialLine { lineId: string; who: Who; name: string; text: string; tr?: string; atSec: number }

/**
 * What outbound calls and screenings have in common: an event hub, a transcript that streams word by
 * word (`line.start`, `line.delta`*, `line.end`) with the prototype's per-word timing, a call clock and
 * the replay needed to rebuild a screen when a client (re)connects.
 */
export abstract class LiveCall {
  readonly hub = new EventHub<LiveEvent>();
  protected readonly lines: TranscriptLine[] = [];
  protected current: PartialLine | null = null;
  private liveTail: { lineId: string; who: Who; name: string; text: string; atSec: number } | null = null;
  protected elapsedSec = 0;
  protected ended: Extract<LiveEvent, { type: 'ended' }> | null = null;
  protected wrappingUp = false;
  /** Script timers: cleared to cut the assistant off mid-line (take over, end). */
  protected script: Timeline;
  private clock: Timeline;
  private lineSeq = 0;

  constructor(protected readonly speed: number, protected readonly log: FastifyBaseLogger) {
    this.script = new Timeline(speed);
    this.clock = new Timeline(speed);
  }

  protected emit(e: LiveEvent): void {
    this.hub.publish(e);
  }

  protected startClock(): void {
    this.clock.every(1000, () => { this.elapsedSec++; this.emit({ type: 'tick', elapsedSec: this.elapsedSec }); });
  }

  protected stopTimers(): void {
    this.script.clear();
    this.clock.clear();
  }

  /** Cut the current script off; any half-said line is closed with the words spoken so far. */
  protected interrupt(): void {
    this.script.clear();
    this.script = new Timeline(this.speed);
    this.closePartial();
  }

  protected closePartial(): void {
    const cur = this.current;
    if (!cur) return;
    this.current = null;
    const text = cur.text.trim();
    this.emit({ type: 'line.end', lineId: cur.lineId, text, ...(cur.tr ? { tr: cur.tr } : {}) });
    if (text) this.lines.push({ who: cur.who, name: cur.name, text, ...(cur.tr ? { tr: cur.tr } : {}), atSec: cur.atSec });
  }

  protected abstract speakerName(line: ScriptLine): string;

  /** Stream one line. Resolves when fully said; never resolves if the script is interrupted meanwhile. */
  protected async say(line: ScriptLine): Promise<void> {
    const tl = this.script;
    const name = this.speakerName(line);
    const lineId = `l${++this.lineSeq}`;
    const cur: PartialLine = { lineId, who: line.who, name, text: '', ...(line.tr ? { tr: line.tr } : {}), atSec: this.elapsedSec };
    this.current = cur;
    this.emit({ type: 'line.start', lineId, who: line.who, name, ...(line.tr ? { tr: line.tr } : {}) });
    let pendingSpace = '';
    for (const part of streamParts(line.text)) {
      if (/^\s+$/.test(part)) { pendingSpace += part; continue; }
      const delta = pendingSpace + part;
      pendingSpace = '';
      cur.text += delta;
      this.emit({ type: 'line.delta', lineId, text: delta });
      await tl.wait(motion.streamWord(part));
    }
    this.current = null;
    this.emit({ type: 'line.end', lineId, text: line.text, ...(line.tr ? { tr: line.tr } : {}) });
    this.lines.push({ who: line.who, name, text: line.text, ...(line.tr ? { tr: line.tr } : {}), atSec: cur.atSec });
  }

  /** Stream an in-progress line on a real call so the user sees speech live before it settles. */
  protected hearPartial(line: ScriptLine): void {
    const name = this.speakerName(line);
    if (this.liveTail && this.liveTail.who === line.who) {
      if (line.text === this.liveTail.text) return;
      if (line.text.startsWith(this.liveTail.text)) {
        const delta = line.text.slice(this.liveTail.text.length);
        this.liveTail.text = line.text;
        this.emit({ type: 'line.delta', lineId: this.liveTail.lineId, text: delta });
        return;
      }
      // If ASR revised earlier words, finalize the old tail and open a fresh bubble.
      const prev = this.liveTail;
      this.liveTail = null;
      this.emit({ type: 'line.end', lineId: prev.lineId, text: prev.text });
      this.lines.push({ who: prev.who, name: prev.name, text: prev.text, atSec: prev.atSec });
    } else if (this.liveTail) {
      const prev = this.liveTail;
      this.liveTail = null;
      this.emit({ type: 'line.end', lineId: prev.lineId, text: prev.text });
      this.lines.push({ who: prev.who, name: prev.name, text: prev.text, atSec: prev.atSec });
    }
    const lineId = `l${++this.lineSeq}`;
    this.liveTail = { lineId, who: line.who, name, text: line.text, atSec: this.elapsedSec };
    this.emit({ type: 'line.start', lineId, who: line.who, name });
    this.emit({ type: 'line.delta', lineId, text: line.text });
  }

  /** Record a line someone else already spoke on a real call: shown at once, never interrupted or re-timed. */
  protected heard(line: ScriptLine): void {
    const name = this.speakerName(line);
    if (this.liveTail && this.liveTail.who === line.who) {
      const tail = this.liveTail;
      this.liveTail = null;
      this.emit({ type: 'line.end', lineId: tail.lineId, text: line.text });
      this.lines.push({ who: line.who, name, text: line.text, atSec: tail.atSec });
      return;
    }
    if (this.liveTail) {
      const prev = this.liveTail;
      this.liveTail = null;
      this.emit({ type: 'line.end', lineId: prev.lineId, text: prev.text });
      this.lines.push({ who: prev.who, name: prev.name, text: prev.text, atSec: prev.atSec });
    }
    const lineId = `l${++this.lineSeq}`;
    this.emit({ type: 'line.start', lineId, who: line.who, name });
    this.emit({ type: 'line.delta', lineId, text: line.text });
    this.emit({ type: 'line.end', lineId, text: line.text });
    this.lines.push({ who: line.who, name, text: line.text, atSec: this.elapsedSec });
  }

  /** Replace what was heard live with the provider's final transcript, showing only lines not seen yet. */
  protected settle(final: ScriptLine[]): void {
    if (this.liveTail) {
      const tail = this.liveTail;
      this.liveTail = null;
      this.emit({ type: 'line.end', lineId: tail.lineId, text: tail.text });
      this.lines.push({ who: tail.who, name: tail.name, text: tail.text, atSec: tail.atSec });
    }
    if (!final.length) return;
    final.slice(this.lines.length).forEach(l => this.heard(l));
    const atSec = this.lines.map(l => l.atSec);
    this.lines.splice(0, this.lines.length, ...final.map((l, i) => ({ who: l.who, name: this.speakerName(l), text: l.text, atSec: atSec[i] ?? this.elapsedSec })));
  }

  protected abstract snapshotHead(): Extract<LiveEvent, { type: 'snapshot' }>;

  /** Extra events after the snapshot that rebuild screen state (intent panels etc.). */
  protected replayExtras(): LiveEvent[] {
    return [];
  }

  /** Subscribe a socket: snapshot first, then the in-flight line so far, then live events. */
  attach(send: (e: LiveEvent) => void): () => void {
    send(this.snapshotHead());
    for (const e of this.replayExtras()) send(e);
    if (this.current) {
      const c = this.current;
      send({ type: 'line.start', lineId: c.lineId, who: c.who, name: c.name, ...(c.tr ? { tr: c.tr } : {}) });
      if (c.text) send({ type: 'line.delta', lineId: c.lineId, text: c.text });
    }
    if (this.liveTail) {
      const t = this.liveTail;
      send({ type: 'line.start', lineId: t.lineId, who: t.who, name: t.name });
      if (t.text) send({ type: 'line.delta', lineId: t.lineId, text: t.text });
    }
    if (this.wrappingUp && !this.ended) send({ type: 'wrapup', label: 'Writing your summary' });
    if (this.ended) { send(this.ended); return () => {}; }
    this.onAttach();
    return this.hub.subscribe(send);
  }

  protected onAttach(): void {}

  get isEnded(): boolean { return this.ended !== null; }

  /** Stop all timers without persisting anything (server shutdown, account deletion). */
  abort(): void {
    this.stopTimers();
  }
}
