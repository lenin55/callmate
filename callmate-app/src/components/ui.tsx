/** Small building blocks that map 1:1 to prototype CSS classes. */
import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { avatarColors, night } from '@callmate/shared';
import { geminiHeader, useTheme } from '@/theme';
import { ms, useMotionK } from '@/theme/motion';
import { Icon, type IconName } from './Icon';
import { Press, type PressProps } from './Press';
import { Txt } from './Txt';

/* ---------- .btn ---------- */
type BtnKind = 'primary' | 'soft' | 'danger' | 'link' | 'ai';
export interface BtnProps extends Omit<PressProps, 'children'> {
  kind?: BtnKind;
  lg?: boolean;
  sm?: boolean;
  icon?: IconName;
  iconSize?: number;
  label: string;
}
export function Btn({ kind = 'primary', lg, sm, icon, iconSize, label, disabled, style, ...rest }: BtnProps) {
  const { c } = useTheme();
  const big = lg || kind === 'ai';
  const resolvedIconSize = iconSize ?? (sm ? 15 : 18);
  const bg = { primary: c.brand, soft: c.surface2, danger: c.danger, link: 'transparent', ai: night.orbAi }[kind];
  const fg = { primary: c.brandInk, soft: c.ink, danger: c.dangerInk, link: c.brandText, ai: night.onAi }[kind];
  return (
    <Press
      scaleTo={disabled ? 1 : 0.97}
      disabled={disabled}
      accessibilityState={{ disabled: !!disabled }}
      style={[{
        height: sm ? 36 : big ? 56 : 44,
        paddingHorizontal: kind === 'link' ? 8 : sm ? 12 : 16,
        borderRadius: sm ? 12 : big ? 18 : 14,
        backgroundColor: bg,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: sm ? 6 : 8,
        opacity: disabled ? 0.4 : 1,
        ...(big ? { alignSelf: 'stretch' } : null),
      }, style]}
      {...rest}
    >
      {icon ? <Icon name={icon} size={resolvedIconSize} color={fg} /> : null}
      <Txt w={600} s={sm ? 13 : big ? 16 : 14} color={fg} numberOfLines={1}>{label}</Txt>
    </Press>
  );
}

/* ---------- .icon-btn ---------- */
export function IconBtn({ icon, size = 20, color, dark, glass, label, onPress, pressed, flip, style, testID }: {
  icon: IconName; size?: number; color?: string; dark?: boolean; glass?: boolean; label: string; onPress?: () => void;
  pressed?: boolean; flip?: boolean; style?: StyleProp<ViewStyle>; testID?: string;
}) {
  const { c } = useTheme();
  const bg = pressed ? c.brand : glass ? geminiHeader.glass : 'transparent';
  const activeBg = pressed ? c.brand : glass ? geminiHeader.glassActive : dark ? night.night3 : c.surface2;
  const fg = pressed ? c.brandInk : color ?? (glass ? geminiHeader.ink : dark ? night.nightInk : c.ink);
  return (
    <Press
      testID={testID}
      accessibilityLabel={label}
      accessibilityState={pressed != null ? { selected: pressed } : undefined}
      onPress={onPress}
      bg={bg}
      activeBg={activeBg}
      style={[
        { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
        glass ? { borderWidth: 1, borderColor: geminiHeader.glassBorder } : null,
        style,
      ]}
    >
      <Icon name={icon} size={size} flip={flip} color={fg} />
    </Press>
  );
}

/* ---------- .av ---------- */
export function Avatar({ hue, initials, spam, size = 44, fontSize = 15 }: {
  hue?: number | null; initials?: string | null; spam?: boolean; size?: number; fontSize?: number;
}) {
  const { c } = useTheme();
  const box: ViewStyle = { width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' };
  if (spam) return <View style={[box, { backgroundColor: c.dangerSoft }]}><Icon name="ban" size={18} color={c.danger} /></View>;
  const col = avatarColors(hue ?? 200, c);
  return (
    <View style={[box, { backgroundColor: col.bg }]}>
      <Txt f="display" w={600} s={fontSize} lh={1.2} color={col.fg}>{initials || '?'}</Txt>
    </View>
  );
}

/* ---------- .sec-label ---------- */
export function SecLabel({ label, action, onAction, right, style }: {
  label: string; action?: string; onAction?: () => void; right?: ReactNode; style?: StyleProp<ViewStyle>;
}) {
  const { c } = useTheme();
  return (
    <View style={[{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 26, marginBottom: 10, marginHorizontal: 2 }, style]}>
      <Txt s={12} w={600} ls={0.08} upper color={c.muted}>{label}</Txt>
      {action ? <Press onPress={onAction} hitSlop={8}><Txt s={13} w={600} color={c.brandText}>{action}</Txt></Press> : right}
    </View>
  );
}

/* ---------- .card surfaces (white, radius, --shadow) ---------- */
export function Card({ r = 22, style, children, testID }: { r?: number; style?: StyleProp<ViewStyle>; children?: ReactNode; testID?: string }) {
  const { c, shadow } = useTheme();
  return <View testID={testID} style={[{ backgroundColor: c.surface, borderRadius: r, boxShadow: shadow }, style]}>{children}</View>;
}
/** `.list`/`.group`: the card that clips its rows. */
export function Group({ r = 22, style, children }: { r?: number; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  return <Card r={r} style={[{ overflow: 'hidden' }, style]}>{children}</Card>;
}

/* ---------- .pill ---------- */
export function Pill({ icon, label, style }: { icon?: IconName; label: string; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  return (
    <View style={[{ height: 26, paddingHorizontal: 10, borderRadius: 999, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, flexDirection: 'row', alignItems: 'center', gap: 5 }, style]}>
      {icon ? <Icon name={icon} size={13} color={c.ink} /> : null}
      <Txt s={12} w={600} lh={1.2} numberOfLines={1}>{label}</Txt>
    </View>
  );
}

/* ---------- .cf-lock / .lockv ---------- */
export function LockLine({ label, style }: { label: string; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 8 }, style]}>
      <Icon name="lock" size={13} color={c.aiText} />
      <Txt s={12} w={600} lh={1.3} color={c.aiText} style={{ flexShrink: 1 }}>{label}</Txt>
    </View>
  );
}

/* ---------- .eq (voice bars) ---------- */
const EQ = { '0%': { height: '25%' }, '50%': { height: '100%' }, '100%': { height: '25%' } } as const;
const EQ_DELAYS = [0, -0.2, -0.45, -0.1, -0.6];
export function Eq({ color, playing = true }: { color: string; playing?: boolean }) {
  const K = useMotionK();
  return (
    <View style={{ flexDirection: 'row', gap: 3, alignItems: 'center', height: 22 }} aria-hidden>
      {EQ_DELAYS.map((d, i) => (
        <Animated.View key={i} style={{
          width: 3, borderRadius: 2, backgroundColor: color, height: '30%',
          animationName: EQ, animationDuration: '900ms', animationDelay: `${d}s`,
          animationIterationCount: K < 1 ? 1 : 'infinite', animationTimingFunction: 'ease-in-out',
          animationPlayState: playing ? 'running' : 'paused',
        }} />
      ))}
    </View>
  );
}

/* ---------- .dots (waiting) ---------- */
const DOT = {
  '0%': { opacity: 0.25, transform: [{ translateY: 0 }] },
  '30%': { opacity: 1, transform: [{ translateY: -3 }] },
  '60%': { opacity: 0.25, transform: [{ translateY: 0 }] },
  '100%': { opacity: 0.25, transform: [{ translateY: 0 }] },
};
export function Dots({ color = night.orbAi }: { color?: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 4 }} aria-hidden>
      {[0, 150, 300].map(d => (
        <Animated.View key={d} style={{
          width: 6, height: 6, borderRadius: 3, backgroundColor: color,
          animationName: DOT, animationDuration: '1200ms', animationDelay: ms(d), animationIterationCount: 'infinite',
        }} />
      ))}
    </View>
  );
}

/* ---------- @keyframes spin ---------- */
export const SPIN = { from: { transform: [{ rotate: '0deg' }] }, to: { transform: [{ rotate: '360deg' }] } };
export function Spinner({ size = 28 }: { size?: number }) {
  return (
    <Animated.View aria-hidden style={{
      width: size, height: size, borderRadius: size / 2, borderWidth: 2.5, borderColor: night.nightLine, borderTopColor: night.orbAi,
      animationName: SPIN, animationDuration: '900ms', animationIterationCount: 'infinite', animationTimingFunction: 'linear',
    }} />
  );
}

/* ---------- @keyframes blink (REC dot, typing caret) ---------- */
export const BLINK = { '0%': { opacity: 1 }, '50%': { opacity: 0.25 }, '100%': { opacity: 1 } };
