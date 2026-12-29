import { useReducedMotion } from 'react-native-reanimated';
import { cubicBezier } from 'react-native-reanimated';
import { motion } from '@callmate/shared';

/** Duration multiplier: the prototype uses K = 0.01 under prefers-reduced-motion. */
export function useMotionK(): number {
  return useReducedMotion() ? 0.01 : 1;
}

/** CSS timing functions for Reanimated CSS animations/transitions. */
export const CSS_EASE = cubicBezier(...motion.ease);
export const CSS_SPRING = cubicBezier(...motion.spring);

export const ms = (n: number) => `${Math.max(0, Math.round(n))}ms` as const;
