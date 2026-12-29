/** SVG strokes that draw themselves (`stroke-dashoffset` → 0), for the All set ring and the done-banner tick. */
import { useEffect } from 'react';
import Animated, { useAnimatedProps, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { EASE } from '@/theme';
import { useMotionK } from '@/theme/motion';

const ACircle = Animated.createAnimatedComponent(Circle);
const APath = Animated.createAnimatedComponent(Path);

function useDraw(len: number, duration: number, delay: number) {
  const K = useMotionK();
  const off = useSharedValue(len);
  useEffect(() => { off.value = withDelay(delay * K, withTiming(0, { duration: duration * K, easing: EASE })); }, [off, duration, delay, K]);
  return useAnimatedProps(() => ({ strokeDashoffset: off.value }));
}

/** `.ring` on All set: 124 px circle draws in 0.9 s, then the marigold tick 0.5 s. */
export function ReadyRing({ brand, tick }: { brand: string; tick: string }) {
  const ring = useDraw(340, 900, 100);
  const check = useDraw(80, 500, 850);
  return (
    <Svg width={124} height={124} viewBox="0 0 120 120" aria-hidden>
      <ACircle cx={60} cy={60} r={54} fill="none" stroke={brand} strokeWidth={4} strokeDasharray={340} animatedProps={ring} transform="rotate(-90 60 60)" />
      <APath d="M38 62l15 15 30-32" fill="none" stroke={tick} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={80} animatedProps={check} />
    </Svg>
  );
}

/** `.dchk` on a fresh summary: mint disc, tick draws in after 0.3 s. */
export function DoneCheck({ fill, stroke }: { fill: string; stroke: string }) {
  const check = useDraw(20, 500, 300);
  return (
    <Svg width={32} height={32} viewBox="0 0 24 24" aria-hidden>
      <Circle cx={12} cy={12} r={11} fill={fill} />
      <APath d="m7 12.5 3.2 3.2L17 9" fill="none" stroke={stroke} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={20} animatedProps={check} />
    </Svg>
  );
}
