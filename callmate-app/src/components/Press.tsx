import { forwardRef, type ReactNode } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { EASE } from '@/theme';
import type { ViewRef } from '@/lib/refs';

const APressable = Animated.createAnimatedComponent(Pressable);

export interface PressProps extends Omit<PressableProps, 'style' | 'children'> {
  style?: StyleProp<ViewStyle>;
  /** `:active { transform: scale(x) }` from the prototype; 1 disables it. */
  scaleTo?: number;
  /** `:active { background }` (rows and icon buttons darken instead of shrinking). */
  activeBg?: string;
  /** Resting background when `activeBg` is used (Reanimated keeps the last animated value otherwise). */
  bg?: string;
  children?: ReactNode;
}

/** A button with the prototype's press feedback (scale .97 over 150 ms with --ease, or a background tint). */
export const Press = forwardRef<ViewRef, PressProps>(function Press(
  { style, scaleTo = 1, activeBg, bg = 'transparent', disabled, onPressIn, onPressOut, children, ...rest }, ref,
) {
  const p = useSharedValue(0);
  const a = useAnimatedStyle(() => ({
    transform: scaleTo === 1 ? [] : [{ scale: 1 - (1 - scaleTo) * p.value }],
    ...(activeBg ? { backgroundColor: p.value > 0.5 ? activeBg : bg } : null),
  }));
  return (
    <APressable
      ref={ref}
      accessibilityRole="button"
      disabled={disabled}
      onPressIn={e => { p.value = withTiming(1, { duration: 150, easing: EASE }); onPressIn?.(e); }}
      onPressOut={e => { p.value = withTiming(0, { duration: 150, easing: EASE }); onPressOut?.(e); }}
      style={[style, a]}
      {...rest}
    >
      {children}
    </APressable>
  );
});
