import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { night, type OrbMode, type Screening } from '@callmate/shared';
import { Icon } from '@/components/Icon';
import { Orb } from '@/components/orb/Orb';
import { Txt } from '@/components/Txt';
import { hexA } from '@/theme';
import { CSS_SPRING, ms, useMotionK } from '@/theme/motion';
import { asIcon } from '@/features/live/parts';

const POP = { from: { opacity: 0, transform: [{ translateY: 10 }, { scale: 0.94 }] }, to: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] } };

/** `.tg` tag pill (neutral / ok / bad). */
export function Tag({ text, tone = 'neutral', icon }: { text: string; tone?: 'neutral' | 'ok' | 'bad'; icon?: string }) {
  const K = useMotionK();
  const color = tone === 'ok' ? night.orbThem : tone === 'bad' ? night.orbDanger : night.nightMuted;
  const border = tone === 'ok' ? hexA(night.orbThem, 0.4) : tone === 'bad' ? hexA(night.orbDanger, 0.45) : night.nightLine;
  const ic = asIcon(icon);
  return (
    <Animated.View style={{
      height: 24, paddingHorizontal: 9, borderRadius: 999, borderWidth: 1, borderColor: border, flexDirection: 'row', gap: 5, alignItems: 'center',
      ...(tone === 'ok' ? { animationName: POP, animationDuration: ms(500 * K), animationTimingFunction: CSS_SPRING, animationFillMode: 'both' as const } : null),
    }}>
      {ic ? <Icon name={ic} size={12} color={color} /> : null}
      <Txt s={12} w={600} lh={1.3} color={color}>{text}</Txt>
    </Animated.View>
  );
}

/** `.inc-caller`: small orb, number, location, tags. */
export function CallerHeader({ screening, tags, mode, speaking, rings, sub }: {
  screening: Screening; tags: Screening['tags']; mode: OrbMode; speaking: boolean; rings: boolean; sub: string;
}) {
  return (
    <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', marginTop: 12 }}>
      <Orb size={72} mode={mode} rings={rings} speaking={speaking} target={0.14} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt f="display" w={600} s={22} lh={1.2} tabular ls={-0.02} accessibilityRole="header">{screening.numberDisplay}</Txt>
        <Txt s={13} color={night.nightMuted}>{sub}</Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
          {tags.map(t => <Tag key={t.text} text={t.text} tone={t.tone} icon={t.icon} />)}
        </View>
      </View>
    </View>
  );
}
