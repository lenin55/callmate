/**
 * Design tokens, copied 1:1 from prototype/index.html `:root`.
 * Colour roles: marigold (ai) = the assistant's voice, mint (them) = the other
 * person, teal (brand) = the brand and the user's own actions.
 * The call surfaces (night*) stay dark in both themes on purpose.
 */

export interface ColorScheme {
  page: string; bg: string; surface: string; surface2: string; ink: string; muted: string; line: string;
  brand: string; brandInk: string; brandSoft: string; brandText: string;
  ai: string; aiText: string; aiSoft: string; holdFill: string;
  them: string; themText: string; themSoft: string;
  danger: string; dangerInk: string; dangerSoft: string;
  knob: string; scrim: string; bezel: string;
  /** Avatar HSL params: background lightness, text lightness, saturation (percent numbers). */
  avL: number; avTl: number; avS: number;
}

export const light: ColorScheme = {
  page: '#E6ECEA', bg: '#F3F6F5', surface: '#FFFFFF', surface2: '#EAF0EE', ink: '#0E201E', muted: '#566A66', line: '#D9E2DF',
  brand: '#0D5C55', brandInk: '#FFFFFF', brandSoft: '#D7EBE7', brandText: '#0D5C55',
  ai: '#E08A1E', aiText: '#94540A', aiSoft: '#FBEBD6', holdFill: '#A9620C',
  them: '#1E9E74', themText: '#13704F', themSoft: '#D6F1E6',
  danger: '#C9402C', dangerInk: '#FFFFFF', dangerSoft: '#FADFD9',
  knob: '#FFFFFF', scrim: 'rgba(6,18,16,0.42)', bezel: '#0A1311',
  avL: 87, avTl: 28, avS: 52,
};

export const dark: ColorScheme = {
  page: '#040A09', bg: '#0A1614', surface: '#11201D', surface2: '#182B27', ink: '#E4EEEB', muted: '#8EA49F', line: '#22362F',
  brand: '#3AB3A3', brandInk: '#03201C', brandSoft: '#123631', brandText: '#62CDBE',
  ai: '#F0A443', aiText: '#F5BA6C', aiSoft: '#33240F', holdFill: '#F7BE6E',
  them: '#3FCB98', themText: '#5FD9AB', themSoft: '#0F3327',
  danger: '#F06A55', dangerInk: '#2A0D08', dangerSoft: '#3A1914',
  knob: '#F3F7F6', scrim: 'rgba(0,0,0,0.55)', bezel: '#1B2B28',
  avL: 24, avTl: 82, avS: 38,
};

/**
 * Top-down Gemini-style foggy theme-green backdrop: extra fill across the header
 * and an inverted-U foggy aura wrapping softly down the left and right borders.
 */
export const geminiHeader = {
  lightGradient: ['#062B27', '#0A4741', '#0D5C55', '#1B8677', '#62C6B4', 'rgba(195,232,223,0.45)', 'rgba(243,246,245,0)'] as const,
  darkGradient: ['#041E1B', '#083A35', '#0D5C55', '#136D62', '#104942', 'rgba(12,40,36,0.45)', 'rgba(10,22,20,0)'] as const,
  locations: [0, 0.18, 0.38, 0.56, 0.74, 0.89, 1] as const,
  fogCenter: '#38C6AD',
  fogLeft: '#189E89',
  fogRight: '#7CE4D0',
  edgeDeep: '#0D5C55',
  edgeMid: '#2BAE98',
  edgeSoft: '#8CDCCF',
  ink: '#FFFFFF',
  muted: 'rgba(232,248,244,0.80)',
  wordmarkAi: '#F5B54D',
  glass: 'rgba(255,255,255,0.14)',
  glassActive: 'rgba(255,255,255,0.24)',
  glassBorder: 'rgba(255,255,255,0.24)',
  chipBg: 'rgba(6,43,39,0.24)',
  chipBorder: 'rgba(255,255,255,0.34)',
  chipActiveInk: '#062B27',
  chipShadow: '0 4px 14px rgba(6,43,39,0.18)',
  dotRing: '#0A4741',
} as const;

/** Always-dark call surface + voice-orb colours (identical in both themes). */
export const night = {
  night: '#061311', night2: '#0F201D', night3: '#16302B', nightLine: 'rgba(234,243,240,0.11)',
  nightInk: '#EAF3F0', nightMuted: '#94ABA5',
  orbAi: '#F2A33A', orbThem: '#3CCB9A', orbYou: '#7FD3FF', orbIdle: '#9DB3AE', orbDanger: '#F0644F',
  endRed: '#E5533D', onAi: '#1E1305',
} as const;

/**
 * Royal Gold / Marigold Luxury palette for the Upgrade experience and Pro/Business badges.
 * Built around the brand's marigold (`--ai`) blended with warm champagne gold and deep obsidian-emerald.
 */
export const gold = {
  obsidian: '#070D0B',
  obsidian2: '#0E1916',
  obsidian3: '#162621',
  velvet: '#171106',
  velvet2: '#251B09',
  champagne: '#FFF5D6',
  light: '#FCE39C',
  bright: '#F7C45F',
  primary: '#E89D28',
  deep: '#B8710B',
  bronze: '#7D4B05',
  inkOnGold: '#1A1003',
  softLight: 'rgba(247,196,95,0.16)',
  softDark: 'rgba(247,196,95,0.13)',
  border: 'rgba(247,196,95,0.42)',
  borderSubtle: 'rgba(247,196,95,0.20)',
  glow: '#F5B54D',
  heroGradient: ['#060D0B', '#0F1E1A', '#1E1708', '#111E1A', '#0A1614'] as const,
  cardGradientDark: ['#221807', '#161107', '#101C19'] as const,
  cardGradientLight: ['#FFFBF0', '#FDF2D6', '#F8E3B0'] as const,
  buttonGradient: ['#FCE39C', '#F5B947', '#DC8E19'] as const,
  badgeGradient: ['#FFE9AD', '#F4B643', '#D48714'] as const,
  shimmerGradient: [
    'rgba(255,245,214,0)',
    'rgba(255,245,214,0.03)',
    'rgba(255,245,214,0.13)',
    'rgba(255,245,214,0.03)',
    'rgba(255,245,214,0)',
  ] as const,
  shimmerLocations: [0, 0.24, 0.5, 0.76, 1] as const,
} as const;

export type OrbMode = 'ai' | 'them' | 'you' | 'idle' | 'danger';
export const orbColor: Record<OrbMode, string> = {
  ai: night.orbAi, them: night.orbThem, you: night.orbYou, idle: night.orbIdle, danger: night.orbDanger,
};

/** Font families as loaded by @expo-google-fonts (RN needs one family per weight). */
export const fonts = {
  display: { 500: 'Sora_500Medium', 600: 'Sora_600SemiBold', 700: 'Sora_700Bold' },
  body: { 400: 'Inter_400Regular', 500: 'Inter_500Medium', 600: 'Inter_600SemiBold' },
  mono: { 500: 'JetBrainsMono_500Medium' },
  /** CSS stacks for web (admin + prototype parity). */
  css: {
    display: '"Sora","Noto Sans Tamil","Noto Sans Devanagari",ui-sans-serif,system-ui,sans-serif',
    body: '"Inter","Noto Sans Tamil","Noto Sans Devanagari","Noto Sans Telugu","Noto Sans Malayalam","Noto Sans Kannada","Noto Sans Bengali",ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif',
    mono: '"JetBrains Mono",ui-monospace,"SF Mono",Menlo,monospace',
  },
} as const;

/** Radii used in the prototype (px). */
export const radius = {
  chip: 999, btn: 14, btnLg: 18, card: 22, cardLg: 24, sheet: 32, dialog: 28, icon: 14, field: 16, tile: 20,
} as const;

/** Motion: the prototype's two curves plus the durations each transition uses (ms). */
export const motion = {
  ease: [0.22, 0.8, 0.24, 1] as const,
  spring: [0.34, 1.45, 0.5, 1] as const,
  revealEase: [0.65, 0.05, 0.25, 1] as const,
  expandEase: [0.5, 0, 0.15, 1] as const,
  duration: {
    push: 440, pop: 380, up: 480, down: 400, reveal: 720, collapse: 620, expand: 600, fade: 330,
    sheetIn: 520, sheetOut: 260, dialogIn: 380, toastIn: 460, toastHold: 2600, rise: 550, riseStagger: 55,
    hold: 1100, headsUpIn: 560, headsUpAuto: 1900,
  },
  /** Word-by-word transcript streaming delay: base + per character (ms). */
  streamWord: (word: string) => 55 + word.length * 11,
} as const;

/** Device frame used by the prototype (for parity screenshots). */
export const device = { width: 390, height: 844, statusBar: 52 } as const;

export const shadow = {
  light: '0 1px 2px rgba(14,32,30,.06),0 10px 28px rgba(14,32,30,.08)',
  dark: '0 1px 2px rgba(0,0,0,.5),0 10px 28px rgba(0,0,0,.35)',
} as const;

/** CSS custom properties (for the admin web app), same names as the prototype. */
export function cssVars(c: ColorScheme): Record<string, string> {
  return {
    '--page': c.page, '--bg': c.bg, '--surface': c.surface, '--surface-2': c.surface2, '--ink': c.ink, '--muted': c.muted, '--line': c.line,
    '--brand': c.brand, '--brand-ink': c.brandInk, '--brand-soft': c.brandSoft, '--brand-text': c.brandText,
    '--ai': c.ai, '--ai-text': c.aiText, '--ai-soft': c.aiSoft, '--hold-fill': c.holdFill,
    '--them': c.them, '--them-text': c.themText, '--them-soft': c.themSoft,
    '--danger': c.danger, '--danger-ink': c.dangerInk, '--danger-soft': c.dangerSoft,
    '--knob': c.knob, '--scrim': c.scrim, '--bezel': c.bezel,
    '--night': night.night, '--night-2': night.night2, '--night-3': night.night3, '--night-line': night.nightLine,
    '--night-ink': night.nightInk, '--night-muted': night.nightMuted,
    '--orb-ai': night.orbAi, '--orb-them': night.orbThem, '--orb-you': night.orbYou, '--orb-idle': night.orbIdle, '--orb-danger': night.orbDanger,
    '--f-display': fonts.css.display, '--f-body': fonts.css.body, '--f-mono': fonts.css.mono,
  };
}

/** Avatar colours from a hue, matching `.av` in the prototype. */
export function avatarColors(hue: number, c: ColorScheme) {
  return { bg: `hsl(${hue}, ${c.avS}%, ${c.avL}%)`, fg: `hsl(${hue}, 45%, ${c.avTl}%)` };
}
