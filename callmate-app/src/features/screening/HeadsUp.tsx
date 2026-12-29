/**
 * `.headsup`: an incoming call the assistant is handling slides down from the top with a small orb,
 * then opens itself after 1.9 s (or on tap) by expanding from its own rect into the full call screen.
 */
import { useEffect, useRef } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { motion, night, type Screening } from '@callmate/shared';
import { Orb } from '@/components/orb/Orb';
import { Txt } from '@/components/Txt';
import { useTopInset } from '@/components/layout';
import { measureOrigin } from '@/nav/NavContext';
import type { Origin } from '@/nav/types';
import { SPRING } from '@/theme';
import { useMotionK } from '@/theme/motion';
import type { ViewRef } from '@/lib/refs';

/** '+91 98401 23456 · Unknown · Chennai' / '+91 124 6630 2291 · Credit card sales' */
const headsUpSub = (s: Screening) => (s.kind === 'spam'
  ? `${s.numberDisplay} · ${s.label}`
  : `${s.numberDisplay} · Unknown · ${s.location.split(',')[0]}`);

export function HeadsUp({ screening, assistant, onOpen }: {
  screening: Screening; assistant: string; onOpen: (s: Screening, origin: Origin | null) => void;
}) {
  const K = useMotionK();
  const top = useTopInset();
  const ref = useRef<ViewRef>(null);
  const done = useRef(false);
  const h = useSharedValue(0);
  const p = useSharedValue(0);
  const spam = screening.kind === 'spam';

  const open = async () => {
    if (done.current) return;
    done.current = true;
    onOpen(screening, await measureOrigin(ref));
  };

  useEffect(() => {
    const t = setTimeout(open, motion.duration.headsUpAuto);
    return () => clearTimeout(t);
    // open() reads refs only; the timer must start once per banner.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const a = useAnimatedStyle(() => ({ transform: [{ translateY: -1.5 * h.value * (1 - p.value) }] }));

  return (
    <Animated.View
      ref={ref}
      collapsable={false}
      onLayout={e => {
        if (h.value) return;
        h.value = e.nativeEvent.layout.height;
        p.value = withTiming(1, { duration: motion.duration.headsUpIn * K, easing: SPRING });
      }}
      style={[{
        position: 'absolute', top: top + 2, left: 10, right: 10, zIndex: 4,
        backgroundColor: night.night2, borderRadius: 26, borderWidth: 1, borderColor: night.nightLine,
        boxShadow: '0 14px 34px rgba(0,0,0,.35)',
      }, a]}
    >
      <Pressable
        testID="headsup"
        accessibilityRole="button"
        accessibilityLabel={spam ? 'Spam call, open' : 'Incoming call, open'}
        onPress={open}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingLeft: 8, paddingRight: 16 }}
      >
        <Orb size={48} mode={spam ? 'danger' : 'ai'} rings target={0.2} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt s={14} w={700} lh={1.5} color={night.nightInk} numberOfLines={1}>
            {spam ? `Spam call · ${assistant} is handling it` : `${assistant} is answering a call`}
          </Txt>
          <Txt s={12} color={night.nightMuted} numberOfLines={1}>{headsUpSub(screening)}</Txt>
        </View>
        <Txt s={13} w={600} color={spam ? night.orbDanger : night.orbAi}>Open</Txt>
      </Pressable>
    </Animated.View>
  );
}
