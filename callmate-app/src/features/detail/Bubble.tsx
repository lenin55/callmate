/** `.bub` transcript bubbles: light (Call summary `.txl`) and night (live call `.tx`) variants. */
import type { ReactNode } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { night } from '@callmate/shared';
import { Icon, type IconName } from '@/components/Icon';
import { Txt } from '@/components/Txt';
import { hexA, useTheme } from '@/theme';
import { CSS_EASE, CSS_SPRING, ms, useMotionK } from '@/theme/motion';

const BUB_IN = {
  from: { opacity: 0, transform: [{ translateY: 10 }, { scale: 0.94 }] },
  to: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] },
};
const TR_IN = { from: { opacity: 0, transform: [{ translateY: 14 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } };

export function Bubble({ who, label, children, tr, showTr = true, live, testID }: {
  who: 'cm' | 'them' | 'you'; label: string; children: ReactNode; tr?: string | null; showTr?: boolean; live?: boolean; testID?: string;
}) {
  const { c } = useTheme();
  const K = useMotionK();
  const cm = who === 'cm';
  const bg = live ? (cm ? hexA(night.orbAi, 0.13) : 'rgba(234,243,240,0.07)') : (cm ? c.aiSoft : c.surface);
  const border = live ? (cm ? hexA(night.orbAi, 0.26) : night.nightLine) : (cm ? 'transparent' : c.line);
  const whoColor = live ? (cm ? night.orbAi : night.orbThem) : (cm ? c.aiText : c.themText);
  return (
    <Animated.View testID={testID} style={{
      maxWidth: '88%', alignSelf: cm ? 'flex-start' : 'flex-end',
      paddingVertical: 10, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderColor: border, backgroundColor: bg,
      ...(cm ? { borderBottomLeftRadius: 6 } : { borderBottomRightRadius: 6 }),
      transformOrigin: cm ? 'left bottom' : 'right bottom',
      ...(live ? { animationName: BUB_IN, animationDuration: ms(450 * K), animationTimingFunction: CSS_SPRING, animationFillMode: 'both' as const } : null),
    }}>
      <Txt s={11} w={600} ls={0.07} upper color={whoColor} style={{ marginBottom: 3 }}>{label}</Txt>
      {children}
      {tr && showTr ? (
        <Animated.View style={{
          marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderStyle: 'dashed', borderTopColor: live ? night.nightLine : c.line,
          ...(live ? { animationName: TR_IN, animationDuration: ms(300 * K), animationTimingFunction: CSS_EASE, animationFillMode: 'both' as const } : null),
        }}>
          <Txt s={13} color={live ? night.nightMuted : c.muted}>{tr}</Txt>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

/** `.bub.sys`: centred pill for connection / instruction notes. */
export function SysBubble({ text, icon, you }: { text: string; icon?: IconName; you?: boolean }) {
  const { c } = useTheme();
  const col = you ? night.orbYou : c.muted;
  return (
    <View style={{
      alignSelf: 'center', borderWidth: 1, borderColor: you ? hexA(night.orbYou, 0.35) : c.line, borderRadius: 999,
      paddingVertical: 5, paddingHorizontal: 12, flexDirection: 'row', gap: 6, alignItems: 'center',
    }}>
      {icon ? <Icon name={icon} size={13} color={col} /> : null}
      <Txt s={12} color={col} align="center" style={{ flexShrink: 1 }}>{text}</Txt>
    </View>
  );
}
