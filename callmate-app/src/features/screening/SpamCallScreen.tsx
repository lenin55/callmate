/** A flagged number gets the brush-off, then the "Blocked & reported" stamp, then back to Home. */
import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useQueryClient } from '@tanstack/react-query';
import { assistantNameOf, night } from '@callmate/shared';
import { Icon } from '@/components/Icon';
import { Txt } from '@/components/Txt';
import { useTopInset } from '@/components/layout';
import { useNav } from '@/nav/NavContext';
import type { ScreenParams } from '@/nav/types';
import { hexA, isWeb } from '@/theme';
import { CSS_SPRING, ms, useMotionK } from '@/theme/motion';
import { invalidateCallData, useMe } from '@/lib/api/queries';
import { useLive } from '@/lib/live';
import { useIsVoiceActive, useLiveVoicePlayback } from '@/lib/voice';
import { LiveGlow, LiveTranscript, RecPill } from '@/features/live/parts';
import { CallerHeader } from './CallerHeader';

const STAMP_IN = {
  from: { opacity: 0, transform: [{ rotate: '-4deg' }, { scale: 1.6 }] },
  to: { opacity: 1, transform: [{ rotate: '-4deg' }, { scale: 1 }] },
};

export function SpamCallScreen({ params }: { params: ScreenParams }) {
  const nav = useNav();
  const qc = useQueryClient();
  const top = useTopInset();
  const K = useMotionK();
  const me = useMe();
  const asst = assistantNameOf(me.data?.settings);
  const s = params.screening!;
  const { state } = useLive(`/v1/screenings/${s.id}/live`);
  const leaving = useRef(false);
  const ended = !!state.ended;
  const streaming = state.items.some(i => i.kind === 'line' && !i.done);
  const mode = ended ? 'idle' : state.speaker?.who === 'cm' ? 'ai' : 'danger';

  const lang = state.language ?? s.language ?? me.data?.settings.defaultLanguage ?? 'en';
  const voiceActive = useIsVoiceActive();
  useLiveVoicePlayback(state.items, lang, me.data?.settings.voice ?? 'diya', !state.realCall, ended);

  useEffect(() => {
    const e = state.ended;
    if (!e || leaving.current || voiceActive) return;
    leaving.current = true;
    invalidateCallData(qc);
    const t = setTimeout(() => nav.go('home', { toast: e.toast ?? 'Spam call blocked', toastIcon: 'ban' }, { t: 'fade' }), 2000);
    return () => clearTimeout(t);
  }, [state.ended, voiceActive, nav, qc]);

  return (
    <View style={{ flex: 1, paddingTop: top }}>
      <View style={{ flex: 1, paddingTop: 4, paddingHorizontal: 20, paddingBottom: 22 }}>
        <LiveGlow mode={mode} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', height: 34 }}>
          <RecPill icon="shield" label="SPAM SHIELD" />
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
            <Icon name="alert" size={14} color={night.orbDanger} />
            <Txt s={13} w={500} color={night.orbDanger}>Flagged number</Txt>
          </View>
        </View>
        <CallerHeader screening={s} tags={state.tags ?? s.tags} mode={mode} speaking={streaming} rings={false}
          sub={[s.location, s.label].filter(Boolean).join(' · ')} />
        <View style={{ flex: 1, minHeight: 0, marginTop: 14 }}>
          <View style={{ marginBottom: 8, minHeight: 28, justifyContent: 'center' }}>
            <Txt s={12} w={600} ls={0.07} upper color={night.nightMuted}>{`${asst} is handling it`}</Txt>
          </View>
          <LiveTranscript items={state.items} showTr nameFor={(w, n) => (w === 'cm' ? asst : n || 'Caller')} testID="spam-tx" />
        </View>
      </View>
      {ended ? (
        <Animated.View testID="stamp" style={[StyleSheet.absoluteFill, {
          zIndex: 4, alignItems: 'center', justifyContent: 'center', backgroundColor: hexA(night.night, 0.72),
          ...(isWeb ? { backdropFilter: 'blur(6px)' } : null),
          animationName: { from: { opacity: 0 }, to: { opacity: 1 } }, animationDuration: ms(300 * K),
        }]}>
          <Animated.View style={{
            alignItems: 'center', gap: 8, paddingVertical: 24, paddingHorizontal: 28, borderRadius: 28, borderWidth: 2, borderColor: night.orbDanger,
            transform: [{ rotate: '-4deg' }],
            animationName: STAMP_IN, animationDuration: ms(520 * K), animationTimingFunction: CSS_SPRING, animationFillMode: 'both',
          }}>
            <Icon name="ban" size={30} color={night.orbDanger} />
            <Txt f="display" w={600} s={24} color={night.orbDanger}>Blocked & reported</Txt>
            <Txt s={13} align="center" color={night.nightMuted} style={{ maxWidth: 200 }}>You won’t hear from this number again.</Txt>
          </Animated.View>
        </Animated.View>
      ) : null}
    </View>
  );
}
