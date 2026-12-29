import { createContext, useContext } from 'react';
import { Platform } from 'react-native';
import { Easing } from 'react-native-reanimated';
import { light, dark, night, gold, geminiHeader, orbColor, motion, radius, shadow, type ColorScheme } from '@callmate/shared';

export { light, dark, night, gold, geminiHeader, orbColor, motion, radius };
export type { ColorScheme };

export interface Theme {
  c: ColorScheme;
  isDark: boolean;
  /** `--shadow` from the prototype, as a CSS box-shadow string (RN 0.76+ renders it natively). */
  shadow: string;
  shadowLg: string;
}

const SHADOW_LG = {
  light: '0 40px 90px rgba(14,32,30,.25), 0 10px 24px rgba(14,32,30,.12)',
  dark: '0 40px 90px rgba(0,0,0,.6), 0 10px 24px rgba(0,0,0,.4)',
};

export function makeTheme(isDark: boolean): Theme {
  return {
    c: isDark ? dark : light,
    isDark,
    shadow: isDark ? shadow.dark : shadow.light,
    shadowLg: isDark ? SHADOW_LG.dark : SHADOW_LG.light,
  };
}

export const ThemeContext = createContext<Theme>(makeTheme(false));
export const useTheme = () => useContext(ThemeContext);

/** Reanimated easings for the prototype's curves. */
export const EASE = Easing.bezier(...motion.ease);
export const SPRING = Easing.bezier(...motion.spring);
export const REVEAL_EASE = Easing.bezier(...motion.revealEase);
export const EXPAND_EASE = Easing.bezier(...motion.expandEase);

/** `#RRGGBB` + alpha → rgba(). Also stands in for `color-mix(in oklab, X n%, transparent)`. */
export function hexA(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** The prototype phone reserves 52 px for its fake status bar; on device the real safe area does that job. */
export const WEB_STATUS_BAR = 52;
export const isWeb = Platform.OS === 'web';

/**
 * The always-dark call surface as a theme, so plain `Txt` defaults to night ink inside call screens,
 * the heads-up banner and dark sheets.
 */
export function nightTheme(base: Theme): Theme {
  return {
    ...base,
    isDark: true,
    c: {
      ...base.c,
      bg: night.night, surface: night.night2, surface2: night.night3,
      ink: night.nightInk, muted: night.nightMuted, line: night.nightLine,
    },
  };
}
