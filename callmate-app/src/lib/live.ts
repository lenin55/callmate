/**
 * Live WebSocket sessions. The server owns the call script; the app only renders events.
 * On (re)connect the server sends `snapshot` first, so a reconnect rebuilds the screen.
 */
import { useEffect, useReducer, useRef, useState } from 'react';
import { streamParts, type GoalState, type LangId, type LiveEvent, type Screening, type UserEvent, type Who } from '@callmate/shared';
import { wsUrl } from './api/client';

export function useSocket<E>(path: string | null, onEvent: (e: E) => void): { connected: boolean } {
  const [connected, setConnected] = useState(false);
  const handler = useRef(onEvent);
  useEffect(() => { handler.current = onEvent; });
  useEffect(() => {
    if (!path) return;
    let ws: WebSocket | null = null, alive = true, attempt = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const open = () => {
      ws = new WebSocket(wsUrl(path));
      ws.onopen = () => { attempt = 0; setConnected(true); };
      ws.onmessage = m => {
        try { handler.current(JSON.parse(String(m.data)) as E); } catch { /* ignore malformed frames */ }
      };
      ws.onclose = () => {
        setConnected(false);
        if (!alive) return;
        timer = setTimeout(open, Math.min(5000, 400 * 2 ** attempt++));
      };
      ws.onerror = () => ws?.close();
    };
    open();
    return () => { alive = false; clearTimeout(timer); ws?.close(); };
  }, [path]);
  return { connected };
}

/* ---------- live call / screening state ---------- */
export interface LiveLine { kind: 'line'; id: string; who: Who; name: string; parts: string[]; tr?: string; done: boolean }
export interface SysItem { kind: 'sys'; id: string; text: string; tone?: 'you' | 'neutral'; icon?: string }
export type LiveItem = LiveLine | SysItem;
type Ended = Extract<LiveEvent, { type: 'ended' }>;

export interface LiveState {
  items: LiveItem[];
  goals: GoalState[];
  status: string | null;
  statusLabel: string | null;
  elapsed: number;
  speaker: { who: Who | null; label: string } | null;
  wrapup: string | null;
  ended: Ended | null;
  tags: Screening['tags'] | null;
  screening: Screening | null;
  listening: boolean | null;
  tookOver: boolean;
  language: LangId | null;
  realCall: boolean;
  snapshotAt: number;
}

export const initialLive: LiveState = {
  items: [], goals: [], status: null, statusLabel: null, elapsed: 0, speaker: null, wrapup: null, ended: null,
  tags: null, screening: null, listening: null, tookOver: false, language: null, realCall: false, snapshotAt: 0,
};

let sysSeq = 0;

function appendParts(parts: string[], delta: string): string[] {
  const next = [...parts];
  const last = next[next.length - 1];
  if (last !== undefined && !/^\s/.test(delta) && !/\s$/.test(last)) next.push(' ');
  next.push(...streamParts(delta));
  return next;
}

export function liveReducer(s: LiveState, e: LiveEvent): LiveState {
  switch (e.type) {
    case 'snapshot':
      return {
        ...s,
        status: e.status, elapsed: e.elapsedSec, goals: e.goals, listening: e.listening, tookOver: e.tookOver,
        language: e.language ?? s.language, realCall: e.realCall ?? false, snapshotAt: Date.now(),
        items: e.lines.map((l, i): LiveItem => l.who === 'sys'
          ? { kind: 'sys', id: `s${i}`, text: l.text }
          : { kind: 'line', id: `l${i}`, who: l.who, name: l.name ?? '', parts: streamParts(l.text), tr: l.tr, done: true }),
      };
    case 'status': return { ...s, status: e.status, statusLabel: e.label };
    case 'tick': return { ...s, elapsed: e.elapsedSec };
    case 'speaker': return { ...s, speaker: { who: e.who, label: e.label }, tookOver: s.tookOver || e.who === 'you' };
    case 'language': return { ...s, language: e.language };
    case 'line.start':
      if (s.items.some(i => i.id === e.lineId)) return s;
      return { ...s, items: [...s.items, { kind: 'line', id: e.lineId, who: e.who, name: e.name, parts: [], tr: e.tr, done: false }] };
    case 'line.delta':
      return { ...s, items: s.items.map(i => (i.kind === 'line' && i.id === e.lineId ? { ...i, parts: appendParts(i.parts, e.text) } : i)) };
    case 'line.end':
      return {
        ...s,
        items: s.items.map(i => (i.kind === 'line' && i.id === e.lineId
          ? { ...i, parts: e.text ? streamParts(e.text) : i.parts, tr: e.tr ?? i.tr, done: true } : i)),
      };
    case 'sys':
      return { ...s, items: [...s.items, { kind: 'sys', id: `sys${++sysSeq}`, text: e.text, tone: e.tone, icon: e.icon }] };
    case 'goal':
      return { ...s, goals: s.goals.map(g => (g.index === e.index ? { ...g, state: e.state, result: e.result ?? g.result } : g)) };
    case 'intent': return { ...s, screening: e.screening, tags: e.screening.tags, language: e.screening.language ?? s.language };
    case 'tags': return { ...s, tags: e.tags };
    case 'wrapup': return { ...s, wrapup: e.label };
    case 'ended': return { ...s, ended: e, status: 'ENDED' };
    default: return s;
  }
}

/** Connects to a live channel and folds its events into screen state. */
export function useLive(path: string | null) {
  const [state, dispatch] = useReducer(liveReducer, initialLive);
  const { connected } = useSocket<LiveEvent>(state.ended ? null : path, dispatch);
  return { state, connected, dispatch };
}

/** The user channel: incoming-call heads-up and data-changed pings. */
export function useUserEvents(enabled: boolean, onEvent: (e: UserEvent) => void) {
  return useSocket<UserEvent>(enabled ? '/v1/events' : null, onEvent);
}
