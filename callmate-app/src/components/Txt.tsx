import { Children, type ReactNode } from 'react';
import { Text, type TextProps, type TextStyle, type StyleProp } from 'react-native';
import { familyFor, scriptRuns, webStack, isWeb, type FontRole, type Weight } from '@/theme/fonts';
import { useTheme } from '@/theme';

export interface TxtProps extends Omit<TextProps, 'style'> {
  /** Font role: Sora headings, Inter text, JetBrains Mono numbers. */
  f?: FontRole;
  w?: Weight;
  /** font-size in px (dp). The prototype phone's base size is 15. */
  s?: number;
  /** line-height multiplier, as in CSS (`line-height: 1.5`). */
  lh?: number;
  /** letter-spacing in em, as in CSS. */
  ls?: number;
  color?: string;
  tabular?: boolean;
  upper?: boolean;
  align?: TextStyle['textAlign'];
  /** CSS `text-wrap: balance | pretty` (web) / balanced line breaking (Android) for headings. */
  balance?: boolean | 'pretty';
  style?: StyleProp<TextStyle>;
  children?: ReactNode;
}

/**
 * Text with the prototype's font stack. Indian-script runs get the matching Noto Sans family
 * (per run when mixed, e.g. "Callmate-இலிருந்து"); Latin stays Sora/Inter/JetBrains Mono.
 */
export function Txt({ f = 'body', w = 400, s = 15, lh = 1.5, ls, color, tabular, upper, align, balance, style, children, ...rest }: TxtProps) {
  const { c } = useTheme();
  const base: TextStyle = {
    fontSize: s,
    lineHeight: Math.round(s * lh * 100) / 100,
    color: color ?? c.ink,
    fontFamily: isWeb ? webStack(f, w) : familyFor(f, w),
    ...(ls != null ? { letterSpacing: ls * s } : null),
    ...(tabular ? { fontVariant: ['tabular-nums'] } : null),
    ...(upper ? { textTransform: 'uppercase' } : null),
    ...(align ? { textAlign: align } : null),
    ...(balance && isWeb ? ({ textWrap: balance === 'pretty' ? 'pretty' : 'balance' } as TextStyle) : null),
  };
  return (
    <Text textBreakStrategy={balance ? 'balanced' : undefined} {...rest} style={[base, style]}>
      {isWeb ? children : withScriptRuns(children, f, w)}
    </Text>
  );
}

function withScriptRuns(children: ReactNode, f: FontRole, w: Weight): ReactNode {
  return Children.map(children, child => {
    if (typeof child !== 'string') return child;
    const runs = scriptRuns(child);
    if (runs.length === 1 && runs[0].script === 'latin') return child;
    return runs.map((r, i) => (
      <Text key={i} style={{ fontFamily: familyFor(f, w, r.script) }}>{r.text}</Text>
    ));
  });
}
