/**
 * `.hold`: press and hold for 1.1 s to place the call. The fill grows linearly while held; letting go
 * early drains it (220 ms), shakes the button and explains why. Only a full hold fires `onConfirm`,
 * with the measured hold time (the API refuses holdMs < 1000).
 */
import { forwardRef, useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { motion } from '@callmate/shared';
import { Icon } from '@/components/Icon';
import { Txt } from '@/components/Txt';
import { EASE, useTheme } from '@/theme';
import type { ViewRef } from '@/lib/refs';

const HOLD_MS = motion.duration.hold;

const haptic = (f: () => Promise<void>) => { if (Platform.OS !== 'web') f().catch(() => {}); };

export const HoldButton = forwardRef<ViewRef, { label: string; onConfirm: (holdMs: number) => void; disabled?: boolean }>(
  function HoldButton({ label, onConfirm, disabled }, ref) {
    const { c } = useTheme();
    const [hint, setHint] = useState('Press and hold for a second');
    const fill = useSharedValue(0);
    const shake = useSharedValue(0);
    const t0 = useRef(0);
    const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const fired = useRef(false);
    useEffect(() => () => clearTimeout(timer.current), []);

    const start = () => {
      if (fired.current || disabled) return;
      t0.current = Date.now();
      setHint('Keep holding…');
      haptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
      cancelAnimation(fill);
      fill.value = 0;
      fill.value = withTiming(1, { duration: HOLD_MS, easing: Easing.linear });
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        fired.current = true;
        setHint('Calling…');
        haptic(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
        onConfirm(Date.now() - t0.current);
      }, HOLD_MS);
    };

    const stop = () => {
      if (fired.current || !t0.current) return;
      clearTimeout(timer.current);
      const p = Math.min(1, (Date.now() - t0.current) / HOLD_MS);
      t0.current = 0;
      cancelAnimation(fill);
      fill.value = withTiming(0, { duration: 220, easing: EASE });
      if (p < 0.98) {
        setHint('Hold a little longer to place the call');
        haptic(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
        // @keyframes nudge: 20% -6px, 50% 5px, 80% -2px over 400 ms
        shake.value = withSequence(
          withTiming(-6, { duration: 80, easing: EASE }), withTiming(5, { duration: 120, easing: EASE }),
          withTiming(-2, { duration: 120, easing: EASE }), withTiming(0, { duration: 80, easing: EASE }),
        );
      }
    };

    const fillStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: fill.value }] }));
    const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));

    return (
      <View>
        <Animated.View ref={ref} collapsable={false} style={[{ marginTop: 22 }, shakeStyle]}>
          <View
            testID="hold"
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityHint="Press and hold for a second to place the call"
            onStartShouldSetResponder={() => true}
            onResponderGrant={start}
            onResponderRelease={stop}
            onResponderTerminate={stop}
            onResponderTerminationRequest={() => false}
            style={{ height: 60, borderRadius: 20, backgroundColor: c.brand, overflow: 'hidden', justifyContent: 'center', ...(Platform.OS === 'web' ? { userSelect: 'none', cursor: 'pointer', touchAction: 'none' } as object : null) }}
          >
            <Animated.View style={[{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: c.holdFill, transformOrigin: 'left center' }, fillStyle]} />
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 }} pointerEvents="none">
              <Icon name="phone" size={20} color={c.brandInk} />
              <Txt s={16} w={600} color={c.brandInk}>{label}</Txt>
            </View>
          </View>
        </Animated.View>
        <View style={{ marginTop: 10, minHeight: 20 }}>
          <Txt s={13} align="center" color={c.muted} testID="hold-hint" accessibilityLiveRegion="polite">{hint}</Txt>
        </View>
      </View>
    );
  },
);
