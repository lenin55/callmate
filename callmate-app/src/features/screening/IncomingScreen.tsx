/** Call screening: the assistant talks to an unknown caller; the user replies, picks up, declines or blocks. */
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useQueryClient } from '@tanstack/react-query';
import { assistantNameOf, fmtDuration, night, type Screening } from '@callmate/shared';
import { Icon, type IconName } from '@/components/Icon';
import { Press } from '@/components/Press';
import { Txt } from '@/components/Txt';
import { Dots } from '@/components/ui';
import { useTopInset } from '@/components/layout';
import { useLayer } from '@/layer/LayerContext';
import { useNav } from '@/nav/NavContext';
import type { ScreenParams } from '@/nav/types';
import { SPRING } from '@/theme';
import { useMotionK } from '@/theme/motion';
import { errorText } from '@/lib/api/client';
import { invalidateCallData, screeningAction, useMe } from '@/lib/api/queries';
import { useLive } from '@/lib/live';
import { stopVoiceQueue, useIsVoiceActive, useLiveVoicePlayback } from '@/lib/voice';
import { LiveGlow, LiveTranscript, modeOf, RecPill } from '@/features/live/parts';
import { ReplyInput } from '@/features/live/LiveScreen';
import { CallerHeader, Tag } from './CallerHeader';

/** Renders the intent sentence, bolding `<b>…</b>` runs the server marks (caller + org). */
function IntentText({ intent }: { intent: NonNullable<Screening['intent']> }) {
  const html = intent.html ?? `<b>${intent.callerName}${intent.org ? ` from ${intent.org}` : ''}</b> ${intent.reason}`;
  const parts = html.replace(/<(?!\/?b>)[^>]+>/g, '').split(/(<b>.*?<\/b>)/);
  return (
    <Txt s={15} lh={1.45} style={{ marginTop: 8 }} testID="intent">
      {parts.map((p, i) => (p.startsWith('<b>')
        ? <Txt key={i} s={15} w={700} lh={1.45}>{p.slice(3, -4)}</Txt>
        : p))}
    </Txt>
  );
}

function RoundBtn({ icon, label, bg, fg, onPress, disabled, size = 22, testID }: {
  icon: IconName; label: string; bg: string; fg: string; onPress: () => void; disabled?: boolean; size?: number; testID?: string;
}) {
  return (
    <Press testID={testID} onPress={onPress} disabled={disabled} accessibilityLabel={label} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
      <View style={{ width: 56, height: 56, borderRadius: 22, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={size} color={fg} />
      </View>
      <Txt s={12} w={500} color={night.nightMuted}>{label}</Txt>
    </Press>
  );
}

export function IncomingScreen({ params }: { params: ScreenParams }) {
  const nav = useNav();
  const layer = useLayer();
  const qc = useQueryClient();
  const top = useTopInset();
  const K = useMotionK();
  const me = useMe();
  const asst = assistantNameOf(me.data?.settings);
  const initial = params.screening!;
  const { state } = useLive(`/v1/screenings/${initial.id}/live`);
  const screening = state.screening ?? initial;
  const tags = state.tags ?? initial.tags;
  const [locked, setLocked] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [typing, setTyping] = useState(false);
  const [reply, setReply] = useState('');
  const leaving = useRef(false);
  const panelIn = useSharedValue(0);
  const panelDim = useSharedValue(1);

  const ended = !!state.ended;
  const onCall = state.status === 'USER_ON_CALL';
  const intent = screening.intent;
  const awaiting = !!intent && !locked && !ended && !onCall;
  const streaming = state.items.some(i => i.kind === 'line' && !i.done);
  const who = state.speaker?.who ?? null;
  const mode = onCall ? 'you' : modeOf(who) === 'idle' ? 'ai' : modeOf(who);

  const lang = state.language ?? screening.language ?? me.data?.settings.defaultLanguage ?? 'en';
  const voiceActive = useIsVoiceActive();
  const voiceWaiting = ended && !onCall && voiceActive;
  useLiveVoicePlayback(state.items, lang, me.data?.settings.voice ?? 'diya', !onCall && !state.realCall, ended);

  useEffect(() => {
    if (intent || onCall) panelIn.value = withTiming(1, { duration: (onCall ? 300 : 520) * K, easing: onCall ? undefined : SPRING });
  }, [!!intent, onCall, K, panelIn]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (onCall) { setLocked(false); setHidden(false); panelDim.value = 1; stopVoiceQueue(); } }, [onCall, panelDim]);

  useEffect(() => {
    const e = state.ended;
    if (!e || leaving.current || voiceWaiting) return;
    leaving.current = true;
    invalidateCallData(qc);
    const t = setTimeout(() => {
      if (e.next === 'detail' && e.callId) nav.go('detail', { id: e.callId, fresh: true }, { t: 'fade', reset: true });
      else nav.go('home', { toast: e.toast ?? 'Number blocked and reported', toastIcon: 'ban' }, { t: 'fade' });
    }, 900);
    return () => clearTimeout(t);
  }, [state.ended, voiceWaiting, nav, qc]);

  const lock = (p: Promise<unknown>) => {
    setLocked(true);
    panelDim.value = withTiming(0.35, { duration: 300 * K });
    const t = setTimeout(() => setHidden(true), 300 * K);
    p.catch(e => { clearTimeout(t); layer.toast(errorText(e), 'alert'); setLocked(false); setHidden(false); panelDim.value = 1; });
  };

  const panelStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, panelIn.value) * panelDim.value,
    transform: [{ translateY: onCall ? 0 : 40 * (1 - panelIn.value) }],
  }));

  const sub = [screening.label, screening.location].filter(Boolean).join(' · ');

  return (
    <View style={{ flex: 1, paddingTop: top }}>
      <View style={{ flex: 1, paddingTop: 4, paddingHorizontal: 20, paddingBottom: 22 }}>
        <LiveGlow mode={mode} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', height: 34 }}>
          <RecPill />
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
            <Icon name="shield" size={14} color={night.orbAi} />
            <Txt s={13} w={500} tabular color={night.orbAi}>{`Screening · ${fmtDuration(state.elapsed)}`}</Txt>
          </View>
        </View>
        <CallerHeader screening={screening} tags={tags} mode={mode} speaking={streaming || onCall} rings={!state.items.length} sub={sub} />
        <View style={{ flex: 1, minHeight: 0, marginTop: 14 }}>
          <View style={{ marginBottom: 8, minHeight: 28, justifyContent: 'center' }}>
            <Txt s={12} w={600} ls={0.07} upper color={night.nightMuted}>{`${asst} is talking to the caller`}</Txt>
          </View>
          <LiveTranscript items={state.items} showTr nameFor={(w, n) => (w === 'cm' ? asst : w === 'you' ? 'You' : n || 'Caller')} testID="screen-tx" />
        </View>
        {!intent && !ended && !onCall ? (
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center', paddingTop: 12, paddingBottom: 2 }}>
            <Dots />
            <Txt s={13} color={night.nightMuted}>{`${asst} is finding out why they called`}</Txt>
          </View>
        ) : null}
        {(intent || onCall) && !hidden && !(ended && !onCall) ? (
          <Animated.View style={[{ marginTop: 12, borderRadius: 26, backgroundColor: night.night2, borderWidth: 1, borderColor: night.nightLine, padding: 16 }, panelStyle]}
            pointerEvents={awaiting || onCall ? 'auto' : 'none'}>
            {onCall ? (
              <View style={{ flexDirection: 'row' }}>
                <RoundBtn icon="phoneoff" size={24} label="End call" bg={night.endRed} fg="#fff" testID="ia-end"
                  onPress={() => lock(screeningAction.end(screening.id))} />
              </View>
            ) : intent ? (
              <>
                <View style={{ alignItems: 'flex-start' }}>
                  <Tag text="Why they called" tone="ok" icon="sparkle" />
                  <IntentText intent={intent} />
                </View>
                <View style={{ marginTop: 14, marginBottom: 8 }}>
                  <Txt s={12} w={600} ls={0.07} upper color={night.nightMuted}>{`Reply through ${asst}`}</Txt>
                </View>
                {typing ? (
                  <ReplyInput value={reply} onChange={setReply} style={{ marginTop: 0 }} placeholder={`Type what ${asst} should say`} label="Your reply" sendLabel="Send reply"
                    onSubmit={() => { if (reply.trim()) lock(screeningAction.reply(screening.id, { text: reply.trim() })); }} />
                ) : (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {screening.replies.map(r => (
                      <Press key={r.key} scaleTo={0.96} testID={`reply-${r.key}`} onPress={() => lock(screeningAction.reply(screening.id, { key: r.key }))}
                        style={{ height: 38, paddingHorizontal: 14, borderRadius: 999, backgroundColor: night.night3, justifyContent: 'center' }}>
                        <Txt s={14} lh={1.3} color={night.nightInk}>{r.label}</Txt>
                      </Press>
                    ))}
                    <Press scaleTo={0.96} onPress={() => setTyping(true)} testID="reply-type"
                      style={{ height: 38, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderStyle: 'dashed', borderColor: night.nightLine, flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                      <Icon name="msg" size={14} color={night.nightMuted} />
                      <Txt s={14} lh={1.3} color={night.nightMuted}>Type a reply</Txt>
                    </Press>
                  </View>
                )}
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
                  <RoundBtn icon="phoneoff" label="Decline" bg={night.endRed} fg="#fff" testID="ia-decline" onPress={() => lock(screeningAction.decline(screening.id))} />
                  <RoundBtn icon="ban" label="Block" bg={night.night3} fg={night.nightInk} testID="ia-block" onPress={() => lock(screeningAction.block(screening.id))} />
                  <RoundBtn icon="phone" label="Pick up" bg={night.orbThem} fg={night.night} testID="ia-pick" onPress={() => lock(screeningAction.pickup(screening.id))} />
                </View>
              </>
            ) : null}
          </Animated.View>
        ) : null}
      </View>
    </View>
  );
}
