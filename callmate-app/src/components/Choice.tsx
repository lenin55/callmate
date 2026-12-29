/** Selectable pieces: `.sel` chips, `.lang` tiles, `.opt` radio rows, `.check` box. */
import { useEffect, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { SPRING, useTheme } from '@/theme';
import { CSS_EASE, CSS_SPRING, ms, useMotionK } from '@/theme/motion';
import { Icon } from './Icon';
import { Press } from './Press';
import { Txt } from './Txt';

const colorTransition = (dur: number) => ({
  transitionProperty: ['backgroundColor', 'borderColor'] as ('backgroundColor' | 'borderColor')[],
  transitionDuration: ms(dur), transitionTimingFunction: CSS_EASE,
});

/** `.sel` (aria-pressed → ink fill). */
export function Sel({ label, on, onPress, testID }: { label: string; on: boolean; onPress: () => void; testID?: string }) {
  const { c } = useTheme();
  const K = useMotionK();
  return (
    <Press onPress={onPress} testID={testID} accessibilityState={{ selected: on }} aria-pressed={on}>
      <Animated.View style={{
        height: 38, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, justifyContent: 'center',
        borderColor: on ? c.ink : c.line, backgroundColor: on ? c.ink : 'transparent', ...colorTransition(200 * K),
      }}>
        <Txt s={14} w={500} lh={1.3} color={on ? c.bg : c.ink}>{label}</Txt>
      </Animated.View>
    </Press>
  );
}

/** A view that pops (scale from → 1 on the spring curve) each time `bump` changes. */
export function Bump({ bump, from = 0.95, duration = 400, style, children }: { bump: number; from?: number; duration?: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const K = useMotionK();
  const s = useSharedValue(1);
  useEffect(() => {
    if (!bump) return;
    s.value = withSequence(withTiming(from, { duration: 0 }), withTiming(1, { duration: duration * K, easing: SPRING }));
  }, [bump, from, duration, K, s]);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return <Animated.View style={[style, a]}>{children}</Animated.View>;
}

/** `.lang` tile with its round tick. */
export function LangTile({ native, name, on, bump, onPress }: { native: string; name: string; on: boolean; bump: number; onPress: () => void }) {
  const { c } = useTheme();
  const K = useMotionK();
  return (
    <Press onPress={onPress} scaleTo={0.97} style={{ flex: 1 }} aria-pressed={on} accessibilityState={{ selected: on }} accessibilityLabel={`${name}`}>
      <Bump bump={bump}>
        <Animated.View style={{
          paddingTop: 14, paddingHorizontal: 14, paddingBottom: 12, borderRadius: 18, borderWidth: 1.5, gap: 2,
          backgroundColor: on ? c.brandSoft : c.surface, borderColor: on ? c.brand : c.line, ...colorTransition(200 * K),
        }}>
          <Txt s={20} w={600} lh={1.35}>{native}</Txt>
          <Txt s={12} color={c.muted}>{name}</Txt>
          <Animated.View style={{
            position: 'absolute', top: 12, right: 12, width: 22, height: 22, borderRadius: 11, borderWidth: 1.5,
            alignItems: 'center', justifyContent: 'center',
            backgroundColor: on ? c.brand : 'transparent', borderColor: on ? c.brand : c.line, ...colorTransition(350 * K),
          }}>
            <Icon name="check" size={14} color={on ? c.brandInk : 'transparent'} />
          </Animated.View>
        </Animated.View>
      </Bump>
    </Press>
  );
}

/** `.opt` radio row (option sheets). The inner dot pops in with the spring. */
export function OptRow({ label, desc, on, onPress }: { label: string; desc: string; on: boolean; onPress: () => void }) {
  const { c } = useTheme();
  const K = useMotionK();
  return (
    <Press onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: on }}>
      <Animated.View style={{
        flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 18, borderWidth: 1.5,
        borderColor: on ? c.brand : c.line, backgroundColor: on ? c.brandSoft : 'transparent', ...colorTransition(200 * K),
      }}>
        <View style={{ flex: 1 }}>
          <Txt w={600}>{label}</Txt>
          <Txt s={13} color={c.muted}>{desc}</Txt>
        </View>
        <Animated.View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: on ? c.brand : c.line, ...colorTransition(250 * K) }}>
          {on && <Animated.View style={{
            position: 'absolute', top: 3, left: 3, right: 3, bottom: 3, borderRadius: 999, backgroundColor: c.brand,
            animationName: { from: { transform: [{ scale: 0 }] }, to: { transform: [{ scale: 1 }] } },
            animationDuration: ms(300 * K), animationTimingFunction: CSS_SPRING,
          }} />}
        </Animated.View>
      </Animated.View>
    </Press>
  );
}

/** `.check` + `.box` */
export function Check({ on, label, onPress, testID }: { on: boolean; label: string; onPress: () => void; testID?: string }) {
  const { c } = useTheme();
  const K = useMotionK();
  return (
    <Press testID={testID} onPress={onPress} accessibilityRole="checkbox" accessibilityState={{ checked: on }} aria-checked={on}
      style={{ flexDirection: 'row', gap: 10, alignItems: 'center', marginTop: 12 }}>
      <Animated.View style={{
        width: 24, height: 24, borderRadius: 8, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center',
        borderColor: on ? c.brand : c.line, backgroundColor: on ? c.brand : 'transparent', ...colorTransition(300 * K),
      }}>
        <Icon name="check" size={15} color={on ? c.brandInk : 'transparent'} />
      </Animated.View>
      <Txt s={14} w={500}>{label}</Txt>
    </Press>
  );
}
