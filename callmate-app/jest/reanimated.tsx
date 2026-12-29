/**
 * Minimal Reanimated stand-in for Jest. Reanimated 4.7's own mock pulls in the CSS runtime, which can't
 * load outside a device. Animations resolve to their end value immediately; CSS animation props are dropped.
 */
import { forwardRef, type ComponentType } from 'react';
import { Image, ScrollView, Text, View } from 'react-native';

const CSS_KEYS = /^(animation|transition)/;
const strip = (style: unknown): unknown => {
  if (Array.isArray(style)) return style.map(strip);
  if (!style || typeof style !== 'object') return style;
  return Object.fromEntries(Object.entries(style).filter(([k]) => !CSS_KEYS.test(k)));
};

function createAnimatedComponent<P extends object>(C: ComponentType<P>) {
  return forwardRef<unknown, P & { style?: unknown; animatedProps?: unknown }>(function Animated({ style, animatedProps, ...rest }, ref) {
    const Comp = C as ComponentType<Record<string, unknown>>;
    return <Comp ref={ref} {...rest} {...(animatedProps as object)} style={strip(style)} />;
  });
}

const identity = <T,>(v: T) => v;
const easing = Object.assign(() => (t: number) => t, { factory: () => (t: number) => t });

const Animated = {
  View: createAnimatedComponent(View),
  Text: createAnimatedComponent(Text),
  ScrollView: createAnimatedComponent(ScrollView),
  Image: createAnimatedComponent(Image),
  createAnimatedComponent,
};

module.exports = {
  __esModule: true,
  default: Animated,
  ...Animated,
  useSharedValue: <T,>(v: T) => ({ value: v, get: () => v, set: () => {} }),
  useDerivedValue: <T,>(fn: () => T) => ({ value: fn() }),
  useAnimatedStyle: (fn: () => object) => fn(),
  useAnimatedProps: (fn: () => object) => fn(),
  useAnimatedKeyboard: () => ({ height: { value: 0 }, state: { value: 0 } }),
  useFrameCallback: () => ({ setActive: () => {} }),
  useReducedMotion: () => false,
  withTiming: identity, withSpring: identity,
  withDelay: (_d: number, a: unknown) => a,
  withSequence: (...a: unknown[]) => a[a.length - 1],
  withRepeat: identity,
  cancelAnimation: () => {},
  interpolateColor: (_v: number, _i: number[], out: string[]) => out[out.length - 1],
  runOnJS: (fn: unknown) => fn,
  Easing: { bezier: easing, linear: (t: number) => t, ease: (t: number) => t, out: identity, in: identity, inOut: identity },
  cubicBezier: () => 'ease', linear: 'linear', steps: () => 'linear',
  ReduceMotion: { System: 'system', Always: 'always', Never: 'never' },
};
