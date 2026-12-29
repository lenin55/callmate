import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { motion } from '@/theme';
import { CSS_EASE, ms, useMotionK } from '@/theme/motion';

const RISE = { from: { opacity: 0, transform: [{ translateY: 14 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } };

/** `.rise`: fade up 14 px over 550 ms with --ease, staggered 55 ms per index. */
export function Rise({ i = 0, style, children, duration = motion.duration.rise, testID }: {
  i?: number; style?: StyleProp<ViewStyle>; children?: ReactNode; duration?: number; testID?: string;
}) {
  const K = useMotionK();
  return (
    <Animated.View
      testID={testID}
      style={[style, {
        animationName: RISE,
        animationDuration: ms(duration * K),
        animationDelay: ms(i * motion.duration.riseStagger * K),
        animationTimingFunction: CSS_EASE,
        animationFillMode: 'both',
      }]}
    >
      {children}
    </Animated.View>
  );
}
