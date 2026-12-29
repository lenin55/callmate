/** Pieces shared by the live call and the screening screens (always night palette). */
import { useRef, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { night, type GoalState, type OrbMode, type Who } from '@callmate/shared';
import { Glow } from '@/components/Glow';
import { Icon, ICONS, type IconName } from '@/components/Icon';
import { Press } from '@/components/Press';
import { StreamText } from '@/components/StreamText';
import { Txt } from '@/components/Txt';
import { BLINK, SPIN } from '@/components/ui';
import { hexA, isWeb, orbColor } from '@/theme';
import { CSS_EASE, CSS_SPRING, ms, useMotionK } from '@/theme/motion';
import type { LiveItem } from '@/lib/live';
import { Bubble, SysBubble } from '@/features/detail/Bubble';
import type { ViewRef, ScrollViewRef } from '@/lib/refs';

export const modeOf = (who: Who | null | undefined): OrbMode => (who === 'cm' ? 'ai' : who === 'them' ? 'them' : who === 'you' ? 'you' : 'idle');
export const speakerColor = (who: Who | null | undefined) =>
  who === 'cm' ? night.orbAi : who === 'them' ? night.orbThem : who === 'you' ? night.orbYou : night.nightMuted;
export const asIcon = (s?: string): IconName | undefined => (s && s in ICONS ? (s as IconName) : undefined);

/** `.live::before`: the glow behind the orb, cross-fading (0.8 s) when the speaker changes. */
export function LiveGlow({ mode }: { mode: OrbMode }) {
  const K = useMotionK();
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: '-20%', left: '-30%', right: '-30%', height: '70%' }}>
      {(Object.keys(orbColor) as OrbMode[]).map(m => (
        <Animated.View key={m} style={{
          position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: m === mode ? 1 : 0,
          transitionProperty: 'opacity', transitionDuration: ms(800 * K),
        }}>
          <Glow color={orbColor[m]} alpha={0.22} />
        </Animated.View>
      ))}
    </View>
  );
}

/** `.rec` */
export function RecPill({ label = 'REC', icon }: { label?: string; icon?: IconName }) {
  return (
    <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', borderWidth: 1, borderColor: night.nightLine, borderRadius: 999, paddingVertical: 3, paddingHorizontal: 10 }}>
      {icon ? <Icon name={icon} size={13} color={night.nightMuted} /> : (
        <Animated.View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: night.orbDanger, animationName: BLINK, animationDuration: '1400ms', animationIterationCount: 'infinite' }} />
      )}
      <Txt f="mono" s={11} ls={0.08} lh={1.5} color={night.nightMuted}>{label}</Txt>
    </View>
  );
}

/** `.goal` chips: dashed → spinning while asked → mint tick with the answer. */
export function GoalChip({ g }: { g: GoalState }) {
  const K = useMotionK();
  const asking = g.state === 'asking', done = g.state === 'done';
  return (
    <Animated.View testID={`goal-${g.index}`} style={{
      height: 36, paddingLeft: 8, paddingRight: 12, borderRadius: 999, borderWidth: 1, flexDirection: 'row', gap: 8, alignItems: 'center',
      borderColor: done ? hexA(night.orbThem, 0.4) : asking ? hexA(night.orbAi, 0.55) : night.nightLine,
      backgroundColor: done ? hexA(night.orbThem, 0.16) : 'transparent',
      transitionProperty: ['backgroundColor', 'borderColor'], transitionDuration: ms(400 * K),
    }}>
      <Animated.View style={{
        width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
        borderWidth: done ? 0 : 1.5, borderStyle: asking || done ? 'solid' : 'dashed',
        borderColor: asking ? night.orbAi : night.nightMuted, ...(asking ? { borderRightColor: 'transparent' } : null),
        backgroundColor: done ? night.orbThem : 'transparent',
        ...(asking ? { animationName: SPIN, animationDuration: '1400ms', animationIterationCount: 'infinite', animationTimingFunction: 'linear' } : null),
      }}>
        <Animated.View style={{
          opacity: done ? 1 : 0, transform: [{ scale: done ? 1 : 0.4 }],
          transitionProperty: ['opacity', 'transform'], transitionDuration: ms(400 * K), transitionTimingFunction: CSS_SPRING,
        }}>
          <Icon name="check" size={13} color={night.night} />
        </Animated.View>
      </Animated.View>
      <Txt s={13} lh={1.3} color={asking || done ? night.nightInk : night.nightMuted}>{done && g.result ? g.result : g.label}</Txt>
    </Animated.View>
  );
}

/** `.tx`: the live transcript, scrolled to the newest line, faded out at the top. */
export function LiveTranscript({ items, showTr, nameFor, testID }: {
  items: LiveItem[]; showTr: boolean; nameFor: (who: Who, name: string) => string; testID?: string;
}) {
  const ref = useRef<ScrollViewRef>(null);
  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      <ScrollView
        ref={ref}
        testID={testID}
        showsVerticalScrollIndicator={false}
        // `.tx` fades its top 28 px out with a CSS mask; native has no mask on a ScrollView, so it scrolls under a hard edge.
        style={isWeb ? ({ maskImage: 'linear-gradient(transparent, #000 28px)', WebkitMaskImage: 'linear-gradient(transparent, #000 28px)' } as object) : undefined}
        onContentSizeChange={() => ref.current?.scrollToEnd({ animated: true })}
        contentContainerStyle={{ gap: 10, paddingTop: 24, paddingBottom: 2 }}
      >
        {items.map(it => it.kind === 'sys'
          ? <SysBubble key={it.id} text={it.text} icon={asIcon(it.icon)} you={it.tone === 'you'} />
          : (
            <Bubble key={it.id} who={it.who} label={nameFor(it.who, it.name)} tr={it.done ? it.tr : null} showTr={showTr} live testID="live-line">
              <StreamText parts={it.parts} typing={!it.done} txt={{ s: 15, lh: 1.5, color: night.nightInk }} />
            </Bubble>
          ))}
      </ScrollView>
    </View>
  );
}

/** `.cb` round call controls. */
export function CallBtn({ icon, iconSize = 22, label, onPress, pressed, disabled, end, refBox, testID }: {
  icon: IconName; iconSize?: number; label: string; onPress: () => void; pressed?: boolean; disabled?: boolean; end?: boolean;
  refBox?: React.Ref<ViewRef>; testID?: string;
}) {
  const K = useMotionK();
  const bg = end ? night.endRed : pressed ? night.nightInk : night.night3;
  const fg = end ? '#fff' : pressed ? night.night : night.nightInk;
  return (
    <Press testID={testID} onPress={onPress} disabled={disabled} accessibilityLabel={label} accessibilityState={{ disabled: !!disabled, selected: pressed }}
      style={{ flex: 1, alignItems: 'center', gap: 6, opacity: disabled ? 0.4 : 1 }}>
      <View ref={refBox} collapsable={false}>
        <Animated.View style={{
          width: 58, height: 58, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: bg,
          transitionProperty: 'backgroundColor', transitionDuration: ms(250 * K), transitionTimingFunction: CSS_EASE,
        }}>
          <Icon name={icon} size={iconSize} color={fg} />
        </Animated.View>
      </View>
      <Txt s={12} w={500} color={night.nightMuted}>{label}</Txt>
    </Press>
  );
}

/** `.wrapup`: "Writing your summary" card that springs up when the call ends. */
export function WrapUp({ title, sub, spinner, action }: {
  title: string; sub: string; spinner: ReactNode; action?: { label: string; onPress: () => void; testID?: string };
}) {
  const K = useMotionK();
  return (
    <Animated.View testID="wrapup" style={{
      position: 'absolute', left: 20, right: 20, bottom: 24, zIndex: 3, backgroundColor: night.night2, borderWidth: 1, borderColor: night.nightLine,
      borderRadius: 24, padding: 18, flexDirection: 'row', gap: 14, alignItems: 'center',
      animationName: { from: { transform: [{ translateY: 130 }] }, to: { transform: [{ translateY: 0 }] } },
      animationDuration: ms(520 * K), animationTimingFunction: CSS_SPRING, animationFillMode: 'both',
    }}>
      {spinner}
      <View style={{ flex: 1 }}>
        <Txt f="display" w={600} s={16}>{title}</Txt>
        <Txt s={13} color={night.nightMuted}>{sub}</Txt>
      </View>
      {action ? (
        <Press testID={action.testID} onPress={action.onPress} scaleTo={0.95}
          style={{ height: 34, paddingHorizontal: 14, borderRadius: 999, backgroundColor: night.night3, borderWidth: 1, borderColor: night.nightLine, justifyContent: 'center' }}>
          <Txt s={13} w={600} color={night.nightInk}>{action.label}</Txt>
        </Press>
      ) : null}
    </Animated.View>
  );
}
