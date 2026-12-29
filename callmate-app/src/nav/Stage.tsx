/**
 * The app's screen stage: a port of the prototype's `go()` / `back()` / `swap()`.
 * Exactly one screen is current; during a transition the previous one stays mounted underneath (or on
 * top, for pop/down/collapse) and is removed when its animation ends. The transition is chosen per
 * navigation, as in the prototype (Home can be reached with fade, reveal or collapse).
 */
import { useCallback, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { CLIP } from './clip';
import { useMotionK } from '@/theme/motion';
import { NavContext } from './NavContext';
import { outgoingLife, outgoingOnTop, TransitionView } from './TransitionView';
import type { Entry, GoOpts, Nav, Origin, ScreenDef, ScreenId, ScreenParams, TransitionType } from './types';

interface Outgoing extends Entry { t: TransitionType; origin: Origin | null }
interface StageState { cur: Entry; curT: TransitionType | null; curOrigin: Origin | null; out: Outgoing | null }

let seq = 0;
const entry = (id: ScreenId, params: ScreenParams = {}): Entry => ({ key: `${id}-${++seq}`, id, params });

export interface StageProps {
  screens: Record<ScreenId, ScreenDef>;
  initial: { id: ScreenId; params?: ScreenParams };
  /** Called before every navigation (close sheets, sync the URL…). */
  onNavigate?: (to: Entry, from: Entry) => void;
  /** Rendered around the stage with access to navigation (tab bar, layer). */
  overlay?: (nav: Nav) => ReactNode;
  frame: (def: ScreenDef, children: ReactNode) => ReactNode;
}

export function Stage({ screens, initial, onNavigate, overlay, frame }: StageProps) {
  // Navigation state lives in a ref so back-to-back go() calls in one tick see each other's result.
  'use no memo';
  const K = useMotionK();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const stRef = useRef<StageState | null>(null);
  if (!stRef.current) stRef.current = { cur: entry(initial.id, initial.params), curT: null, curOrigin: null, out: null };
  const [, force] = useReducer((x: number) => x + 1, 0);
  const setSt = (next: StageState | ((s: StageState) => StageState)) => {
    stRef.current = typeof next === 'function' ? next(stRef.current!) : next;
    force();
  };
  const st = stRef.current;
  const stack = useRef<{ id: ScreenId; params: ScreenParams }[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const go = useCallback((id: ScreenId, params: ScreenParams = {}, o: GoOpts = {}) => {
    const def = screens[id];
    if (!def) return;
    const prev = stRef.current!.cur;
    const t: TransitionType = o.t ?? (def.tab ? 'fade' : 'push');
    if (def.tab || o.reset) stack.current = [];
    else if (!o.replace && t !== 'pop' && t !== 'down') stack.current.push({ id: prev.id, params: prev.params });
    const next = entry(id, params);
    onNavigate?.(next, prev);
    clearTimeout(timer.current);
    const out: Outgoing = { ...prev, t, origin: o.origin ?? null };
    setSt({ cur: next, curT: t, curOrigin: o.origin ?? null, out });
    timer.current = setTimeout(() => setSt(s => (s.out?.key === out.key ? { ...s, out: null } : s)), outgoingLife(t) * K);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screens, onNavigate, K]);

  const back = useCallback(() => {
    const cur = stRef.current!.cur;
    const def = screens[cur.id];
    const prev = stack.current.pop();
    const t = def.backT ?? 'pop';
    if (prev) go(prev.id, prev.params, { t });
    else go(def.parent ?? 'home', {}, { t });
  }, [screens, go]);

  const nav = useMemo<Nav>(() => ({ go, back, current: st.cur, size }), [go, back, st.cur, size]);

  const render = (e: Entry) => {
    const def = screens[e.id];
    const C = def.component;
    return frame(def, <C params={e.params} />);
  };

  const { cur, out, curT, curOrigin } = st;
  const ready = size.width > 0;
  const outTop = out ? outgoingOnTop(out.t) : false;
  // Same order every render (keyed), so React keeps both screens mounted as they change roles.
  const views = [out, cur].filter(Boolean) as (Entry | Outgoing)[];

  return (
    <NavContext.Provider value={nav}>
      <View style={{ flex: 1, overflow: CLIP }} onLayout={e => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
        {ready && views.map(e => {
          const isOut = e === out;
          return (
            <TransitionView
              key={e.key}
              role={isOut ? 'out' : curT ? 'in' : 'still'}
              t={isOut ? out!.t : curT ?? 'fade'}
              origin={isOut ? out!.origin : curOrigin}
              width={size.width}
              height={size.height}
              k={K}
              zIndex={isOut ? (outTop ? 2 : 0) : 1}
            >
              {render(e)}
            </TransitionView>
          );
        })}
        {ready && overlay?.(nav)}
      </View>
    </NavContext.Provider>
  );
}
