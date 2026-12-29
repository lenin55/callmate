import { useEffect } from 'react';
import { Pressable } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { SPRING, useTheme } from '@/theme';
import { useMotionK } from '@/theme/motion';

export interface SwitchProps {
  value: boolean;
  onChange?: (next: boolean) => void;
  label: string;
  /** Track colours: `.switch` is line → brand; the screening card overrides both. */
  onColor?: string;
  offColor?: string;
  disabled?: boolean;
  testID?: string;
}

/** `.switch`: 50×30 track, 24 px knob, knob slides 20 px with the spring curve (400 ms), track fades 250 ms. */
export function Switch({ value, onChange, label, onColor, offColor, disabled, testID }: SwitchProps) {
  const { c } = useTheme();
  const K = useMotionK();
  const on = useSharedValue(value ? 1 : 0);
  const knob = useSharedValue(value ? 1 : 0);
  useEffect(() => {
    on.value = withTiming(value ? 1 : 0, { duration: 250 * K });
    knob.value = withTiming(value ? 1 : 0, { duration: 400 * K, easing: SPRING });
  }, [value, K, on, knob]);
  const offC = offColor ?? c.line, onC = onColor ?? c.brand;
  const track = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(on.value, [0, 1], [offC, onC]) }));
  const k = useAnimatedStyle(() => ({ transform: [{ translateX: knob.value * 20 }] }));
  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled }}
      aria-checked={value}
      disabled={disabled}
      onPress={() => onChange?.(!value)}
      hitSlop={6}
    >
      <Animated.View style={[{ width: 50, height: 30, borderRadius: 999 }, track]}>
        <Animated.View
          style={[{
            position: 'absolute', top: 3, left: 3, width: 24, height: 24, borderRadius: 12,
            backgroundColor: c.knob, boxShadow: '0 1px 3px rgba(0,0,0,.28)',
          }, k]}
        />
      </Animated.View>
    </Pressable>
  );
}
