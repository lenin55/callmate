import { memo } from 'react';
import { SvgXml } from 'react-native-svg';
import { useTheme } from '@/theme';

/** The prototype's ICONS, verbatim (24 viewBox, stroke 1.8, round caps and joins). */
const PH = '<path d="M5 4h3.5l1.5 4-2 1.5a11 11 0 0 0 6.5 6.5l1.5-2 4 1.5V19a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>';
export const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/>',
  calls: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  shield: '<path d="M12 3 4.5 6v6c0 4.5 3.2 7.8 7.5 9 4.3-1.2 7.5-4.5 7.5-9V6z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  phone: PH,
  phoneoff: `<g transform="rotate(135 12 12)">${PH}</g>`,
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  send: '<path d="M4 12 20 4l-6 16-3-7z"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  chev: '<path d="m9 5 7 7-7 7"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>',
  pause: '<path d="M8.5 5v14M15.5 5v14" stroke-width="3"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z"/>',
  ear: '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/>',
  join: '<circle cx="10" cy="8" r="4"/><path d="M3 21c1.3-3.6 4-5.5 7-5.5 1.4 0 2.7.4 3.8 1.1M18 14v6M15 17h6"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7z"/>',
  msg: '<path d="M4 5h16v11H9l-5 4z"/>',
  ban: '<circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/>',
  in: '<path d="M17 7 7 17M7 9v8h8"/>',
  out: '<path d="M7 17 17 7M9 7h8v8"/>',
  translate: '<path d="M4 5h9M8.5 3v2M6 5c.5 3 2.5 5.5 5 7M11 5c-.8 3.5-3 6.5-6 8"/><path d="m13 21 4-9 4 9M14.5 18h5"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  book: '<rect x="5" y="3" width="14" height="18" rx="2"/><circle cx="12" cy="10" r="2.5"/><path d="M8.5 16c.8-1.6 2-2.4 3.5-2.4s2.7.8 3.5 2.4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  thumb: '<path d="M7 11v9H4v-9zM7 11l4-8c1.5 0 2.5 1 2.5 2.5V9h5a2 2 0 0 1 2 2.3l-1.2 6.5A2 2 0 0 1 17.3 20H7"/>',
  box: '<path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5 12 12l9-4.5M12 12v9"/>',
  alert: '<path d="M12 3 2.5 20h19z"/><path d="M12 10v4M12 17v.5"/>',
  cal: '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  vol: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/>',
  wave: '<path d="M3 12h2M7 8v8M11 5v14M15 9v6M19 11v2M21 12h0"/>',
  crown: '<path d="M3 18h18M4.5 15l-1.5-8 5.5 4L12 5l3.5 6 5.5-4-1.5 8z"/>',
  bolt: '<path d="M13 2 4.5 13.5H12L11 22l8.5-11.5H12z"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5 15.4 17.5M15.4 6.5 8.6 10.5"/>',
  briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>',
  dial: '<circle cx="5" cy="5" r="1"/><circle cx="12" cy="5" r="1"/><circle cx="19" cy="5" r="1"/><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="19" r="1"/><circle cx="12" cy="19" r="1"/><circle cx="19" cy="19" r="1"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z"/>',
} as const;
export type IconName = keyof typeof ICONS;

const xmlFor = (n: IconName, flip?: boolean) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${
    flip ? `<g transform="matrix(1 0 0 -1 0 24)">${ICONS[n]}</g>` : ICONS[n]}</svg>`;

export const Icon = memo(function Icon({ name, size = 20, color, flip }: { name: IconName; size?: number; color?: string; flip?: boolean }) {
  const { c } = useTheme();
  return <SvgXml xml={xmlFor(name, flip)} width={size} height={size} color={color ?? c.ink} />;
});

/** The Callmate mark (Halo Cadence): filled teal tile or clean no-bg mark with white lines and yellow AI star. */
export const Logo = memo(function Logo({ size = 30, variant = 'filled' }: { size?: number; variant?: 'filled' | 'outline' }) {
  const { c } = useTheme();
  const xml = variant === 'outline'
    ? `<svg viewBox="0 0 64 64"><g fill="none" stroke-linecap="round"><path d="M 32 10 A 22 22 0 1 0 54 32" stroke="#FFFFFF" stroke-width="3.2"/><line x1="23" y1="26" x2="23" y2="38" stroke="#FFFFFF" stroke-width="4.2"/><line x1="32" y1="20.5" x2="32" y2="43.5" stroke="#FFFFFF" stroke-width="4.2"/><line x1="41" y1="26" x2="41" y2="38" stroke="#FFFFFF" stroke-width="4.2"/><path d="M 48.5 6.5 Q 50.48 13.52 57.5 15.5 Q 50.48 17.48 48.5 24.5 Q 46.52 17.48 39.5 15.5 Q 46.52 13.52 48.5 6.5 Z" fill="#F2A33A"/></g></svg>`
    : `<svg viewBox="0 0 64 64"><rect width="64" height="64" rx="18" fill="${c.brand}"/><g fill="none" stroke-linecap="round"><path d="M 32 12 A 20 20 0 1 0 52 32" stroke="#FFFFFF" stroke-width="3.2"/><line x1="23.8" y1="26.5" x2="23.8" y2="37.5" stroke="#FFFFFF" stroke-width="4.2"/><line x1="32" y1="21.5" x2="32" y2="42.5" stroke="#FFFFFF" stroke-width="4.2"/><line x1="40.2" y1="26.5" x2="40.2" y2="37.5" stroke="#FFFFFF" stroke-width="4.2"/><path d="M 47 8.8 Q 48.8 15.2 55.2 17 Q 48.8 18.8 47 25.2 Q 45.2 18.8 38.8 17 Q 45.2 15.2 47 8.8 Z" fill="#F2A33A"/></g></svg>`;
  return <SvgXml xml={xml} width={size} height={size} />;
});
