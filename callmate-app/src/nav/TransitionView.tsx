/**
 * One screen in the stage, animated exactly like the prototype's `swap()`.
 *
 * Clip transitions (reveal / collapse / expand) use the wrapper trick instead of CSS clip-path, which
 * React Native lacks: the outer view is the clip shape (an absolutely positioned box with animated
 * position, size and borderRadius plus `overflow: hidden`) and the full-screen content inside it is
 * counter-offset so it stays still. The tree is the same for every transition type, so a screen that
 * changes role (incoming → outgoing) never remounts.
 */
import { useEffect, type ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { motion } from '@callmate/shared';
import { EASE, EXPAND_EASE, REVEAL_EASE } from '@/theme';
import type { Origin, TransitionType } from './types';
import { CLIP } from './clip';

export type Role = 'still' | 'in' | 'out';

export function transitionTiming(t: TransitionType, role: 'in' | 'out') {
  const d = motion.duration;
  switch (t) {
    case 'push': return { duration: d.push, delay: 0, easing: EASE };
    case 'pop': return { duration: d.pop, delay: 0, easing: EASE };
    case 'up': return { duration: d.up, delay: 0, easing: EASE };
    case 'down': return { duration: d.down, delay: 0, easing: EASE };
    case 'reveal': return { duration: d.reveal, delay: 0, easing: role === 'in' ? REVEAL_EASE : EASE };
    case 'collapse': return { duration: d.collapse, delay: 0, easing: EASE };
    case 'expand': return { duration: d.expand, delay: 0, easing: role === 'in' ? EXPAND_EASE : EASE };
    default: return role === 'in' ? { duration: d.fade, delay: 90, easing: EASE } : { duration: 160, delay: 0, easing: EASE };
  }
}

/** How long the outgoing screen must stay mounted (the prototype removes it at dur + 60). */
export function outgoingLife(t: TransitionType): number {
  const map: Record<TransitionType, number> = {
    push: motion.duration.push, pop: motion.duration.pop, up: motion.duration.up, down: motion.duration.down,
    reveal: motion.duration.reveal, collapse: motion.duration.collapse, expand: motion.duration.expand, fade: 420,
  };
  return map[t] + 60;
}

/** Outgoing screen sits on top for transitions that move it away (pop, down, collapse). */
export const outgoingOnTop = (t: TransitionType) => t === 'pop' || t === 'down' || t === 'collapse';

interface Props {
  role: Role;
  t: TransitionType;
  origin: Origin | null;
  width: number;
  height: number;
  k: number;
  zIndex: number;
  children: ReactNode;
}

export function TransitionView({ role, t, origin, width: W, height: H, k, zIndex, children }: Props) {
  // p: 0 → 1 over the transition for this screen's role. 'still' is p = 1 of an 'in'.
  const p = useSharedValue(role === 'in' ? 0 : 1);
  const r = useSharedValue<'in' | 'out' | 'still'>(role);
  const ty = useSharedValue<TransitionType>(t);

  useEffect(() => {
    r.value = role;
    ty.value = t;
    if (role === 'still') { p.value = 1; return; }
    const { duration, delay, easing } = transitionTiming(t, role);
    p.value = 0;
    p.value = withDelay(delay * k, withTiming(1, { duration: duration * k, easing }));
  }, [role, t, k, p, r, ty]);

  const ox = origin ? origin.x : W / 2, oy = origin ? origin.y : H - 120;
  const far = origin ? Math.hypot(Math.max(ox, W - ox), Math.max(oy, H - oy)) : H;
  const rect = origin ?? { left: 0, top: 0, right: W, bottom: H, x: W / 2, y: H / 2 };

  const clip = useAnimatedStyle(() => {
    const v = p.value, role = r.value, t = ty.value;
    const circle = (rad: number) => ({ left: ox - rad, top: oy - rad, width: rad * 2, height: rad * 2, borderRadius: rad });
    // Once a clip-in has finished, go back to the plain screen box (no giant rounded clip left behind).
    if (role === 'in' && v >= 1) return { left: 0, top: 0, width: W, height: H, borderRadius: 0 };
    if (role === 'in' && t === 'reveal') return circle(far * v);
    if (role === 'out' && t === 'collapse') return circle(far * (1 - v));
    if (role === 'in' && t === 'expand') {
      const left = rect.left * (1 - v), top = rect.top * (1 - v);
      const right = W - (W - rect.right) * (1 - v), bottom = H - (H - rect.bottom) * (1 - v);
      return { left, top, width: right - left, height: bottom - top, borderRadius: 26 * (1 - v) };
    }
    return { left: 0, top: 0, width: W, height: H, borderRadius: 0 };
  });

  const inner = useAnimatedStyle(() => {
    const v = p.value, role = r.value, t = ty.value;
    // Counter-offset the content by the clip box's position so it stays put.
    let cl = 0, ct = 0;
    if (role === 'in' && v >= 1) { /* settled */ }
    else if (role === 'in' && t === 'reveal') { const rad = far * v; cl = ox - rad; ct = oy - rad; }
    else if (role === 'out' && t === 'collapse') { const rad = far * (1 - v); cl = ox - rad; ct = oy - rad; }
    else if (role === 'in' && t === 'expand') { cl = rect.left * (1 - v); ct = rect.top * (1 - v); }
    let tx = 0, tyy = 0, s = 1, o = 1;
    if (role === 'in') {
      if (t === 'push') tx = W * (1 - v);
      else if (t === 'pop') { tx = -0.28 * W * (1 - v); o = 0.6 + 0.4 * v; }
      else if (t === 'up') tyy = H * (1 - v);
      else if (t === 'down') { s = 0.94 + 0.06 * v; o = 0.5 + 0.5 * v; }
      else if (t === 'collapse') { s = 0.96 + 0.04 * v; o = 0.6 + 0.4 * v; }
      else if (t === 'fade') { o = v; tyy = 14 * (1 - v); s = 0.985 + 0.015 * v; }
    } else if (role === 'out') {
      if (t === 'push') { tx = -0.28 * W * v; o = 1 - 0.4 * v; }
      else if (t === 'pop') tx = W * v;
      else if (t === 'up') { s = 1 - 0.06 * v; o = 1 - 0.5 * v; }
      else if (t === 'down') tyy = H * v;
      else if (t === 'reveal') s = 1 - 0.04 * v;
      else if (t === 'expand') o = 1 - 0.6 * v;
      else if (t === 'fade') o = 1 - v;
    }
    return { left: -cl, top: -ct, opacity: o, transform: [{ translateX: tx }, { translateY: tyy }, { scale: s }] };
  });

  // brightness(.7) on the screen behind a reveal = a 30 % black veil.
  const veil = useAnimatedStyle(() => ({ opacity: r.value === 'out' && ty.value === 'reveal' ? 0.3 * p.value : 0 }));

  return (
    <Animated.View
      pointerEvents={role === 'out' ? 'none' : 'auto'}
      style={[{ position: 'absolute', overflow: CLIP, zIndex }, clip]}
    >
      <Animated.View style={[{ position: 'absolute', width: W, height: H }, inner]}>
        {children}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }, veil]} />
      </Animated.View>
    </Animated.View>
  );
}
