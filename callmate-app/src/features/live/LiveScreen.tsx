/**
 * Live AI call. Everything on screen is driven by `/v1/tasks/:id/live` events; the controls only POST
 * intents (listen, instruct, take over, end) and the server answers with more events.
 */
import { useEffect, useRef, useState } from 'react';
import { ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { assistantNameOf, fmtClock, LANG, night, toneForContact, type GoalState } from '@callmate/shared';
import { Icon } from '@/components/Icon';
import { Orb } from '@/components/orb/Orb';
import { Press } from '@/components/Press';
import { Txt } from '@/components/Txt';
import { Btn, Spinner } from '@/components/ui';
import { useTopInset } from '@/components/layout';
import { CancelBtn, Grab, SheetSub, SheetTitle } from '@/layer/LayerProvider';
import { useLayer } from '@/layer/LayerContext';
import { measureOrigin, useNav } from '@/nav/NavContext';
import type { ScreenParams } from '@/nav/types';
import { familyFor, isWeb, webStack } from '@/theme/fonts';
import { errorText } from '@/lib/api/client';
import { invalidateCallData, taskAction, useMe, useTask } from '@/lib/api/queries';
import { useLive } from '@/lib/live';
import { useMicPermission } from '@/lib/micPermission';
import { useCallRingback } from '@/lib/ringtone';
import {
  isMicSupported, langFromBcp47, startMicCapture, stopVoiceQueue,
  useIsVoiceActive, useLiveVoicePlayback, useVoiceDictation, type MicSession,
} from '@/lib/voice';
import { CallBtn, GoalChip, LiveGlow, LiveTranscript, modeOf, RecPill, speakerColor, WrapUp } from './parts';
import type { ViewRef, TextInputRef, ScrollViewRef } from '@/lib/refs';

export function LiveScreen({ params }: { params: ScreenParams }) {
  const nav = useNav();
  const layer = useLayer();
  const qc = useQueryClient();
  const top = useTopInset();
  const { height } = useWindowDimensions();
  const taskId = params.taskId ?? '';
  const task = useTask(taskId);
  const me = useMe();
  const asst = assistantNameOf(me.data?.settings);
  const user = me.data?.user.displayName ?? 'you';
  const { state } = useLive(taskId ? `/v1/tasks/${taskId}/live` : null);
  const [showTr, setShowTr] = useState(true);
  const [listening, setListening] = useState<boolean | null>(null);
  const [ending, setEnding] = useState(false);
  const [youPulse, setYouPulse] = useState(false);
  const [micState, setMicState] = useState<'idle' | 'recording' | 'sending'>('idle');
  const micRef = useRef<MicSession | null>(null);
  const endRef = useRef<ViewRef>(null);
  const goalsRef = useRef<ScrollViewRef>(null);
  const goalsW = useRef(0);
  const chipBox = useRef<Record<number, { x: number; width: number }>>({});
  const leaving = useRef(false);
  const micPerm = useMicPermission();
  const voiceActive = useIsVoiceActive();

  const t = task.data;
  const name = t?.contact.name ?? (task.isLoading ? 'Connecting…' : '');
  const lang = state.language ?? t?.language ?? 'en';
  const ended = !!state.ended;
  const ringing = !ended && !ending && (state.status === null || ['RINGING', 'DIALLING', 'CONFIRMED'].includes(state.status)) && state.elapsed === 0;
  const connected = !ended && !ringing;
  const streaming = state.items.some(i => i.kind === 'line' && !i.done);
  const who = state.speaker?.who ?? null;
  const tookOver = state.tookOver;
  const mode = ended ? 'idle' : tookOver ? 'you' : modeOf(who);
  const listenOn = listening ?? state.listening ?? t?.listenLive ?? true;
  const voiceId = me.data?.settings.voice ?? 'diya';
  const tone = toneForContact(t?.contact.name, t?.contact.tag);
  const voiceWaiting = ended && listenOn && !tookOver && voiceActive;

  // Ringback tone while dialling/ringing + crisp chime on pickup (never touches the call audio leg).
  useCallRingback(ringing, connected, ended);

  // A real call is text only: reading its lines aloud would pass off a made-up voice as the call.
  useLiveVoicePlayback(state.items, lang, voiceId, listenOn && !tookOver && !state.realCall, ended, tone);

  useEffect(() => () => { micRef.current?.cancel(); }, []);

  const toggleMic = async () => {
    if (ended || tookOver || micState === 'sending') return;
    if (micState === 'recording' && micRef.current) {
      const session = micRef.current;
      micRef.current = null;
      setMicState('sending');
      try {
        const res = await session.stopAndTranscribe();
        if (res.transcript) {
          await taskAction.speak(taskId, res.transcript, langFromBcp47(res.languageCode));
        } else {
          layer.toast('Didn’t catch that — try speaking closer to the mic', 'mic');
        }
      } catch (e) {
        layer.toast(errorText(e), 'alert');
      } finally {
        setMicState('idle');
      }
      return;
    }
    let denied = false;
    const session = await startMicCapture({
      confirmPermission: micPerm.confirmPermission,
      onPermissionDenied: () => { denied = true; micPerm.onPermissionDenied(); },
    });
    if (!session) {
      if (!denied && isWeb) layer.toast('Allow microphone access in your browser to speak live', 'mic');
      return;
    }
    micRef.current = session;
    setMicState('recording');
    layer.toast(`Speak as ${name || 'caller'} — tap again to send`, 'mic');
  };

  // After taking over, the orb keeps pulsing for the user's voice (prototype: 0.8 s every 1.7 s).
  useEffect(() => {
    if (!tookOver || ended) return;
    let off: ReturnType<typeof setTimeout>;
    const id = setInterval(() => { setYouPulse(true); off = setTimeout(() => setYouPulse(false), 800); }, 1700);
    return () => { clearInterval(id); clearTimeout(off); };
  }, [tookOver, ended]);

  // Wait for queued call audio to finish (unless muted/skipped/took over), then show wrap-up for 1.5 s and leave.
  useEffect(() => {
    const e = state.ended;
    if (!e || leaving.current) return;
    if (voiceWaiting) return;
    leaving.current = true;
    invalidateCallData(qc);
    const timer = setTimeout(async () => {
      if (e.next === 'detail' && e.callId) nav.go('detail', { id: e.callId, fresh: true }, { t: 'fade', reset: true });
      else nav.go('home', { fresh: e.callId ?? undefined, toast: e.toast }, { t: 'collapse', origin: await measureOrigin(endRef) });
    }, 1500);
    return () => clearTimeout(timer);
  }, [state.ended, voiceWaiting, nav, qc]);

  // Centre the goal being asked (scrollIntoView({ inline: 'center' }) in the prototype).
  const asking = state.goals.find(g => g.state === 'asking')?.index;
  useEffect(() => {
    const box = asking == null ? null : chipBox.current[asking];
    if (box) goalsRef.current?.scrollTo({ x: Math.max(0, box.x - (goalsW.current - box.width) / 2), animated: true });
  }, [asking]);

  const act = (p: Promise<unknown>) => p.catch(e => layer.toast(errorText(e), 'alert'));

  const goals: GoalState[] = state.goals.length ? state.goals : (t?.plan ?? []).map((label, index) => ({ index, label, state: 'pending' }));
  const wasConnected = connected || state.elapsed > 0;
  const status = ended
    ? (state.elapsed ? `Ended · ${fmtClock(state.elapsed)}` : 'Cancelled')
    : ending ? (wasConnected ? 'Ending…' : 'Cancelling…')
      : ringing ? 'Ringing…' : `Connected · ${fmtClock(state.elapsed)}`;
  const speakerLabel = ended
    ? 'Call ended'
    : ending ? (wasConnected ? 'Wrapping up the call…' : 'Cancelling call…')
      : tookOver && who === 'you' ? 'You’re on the call'
        : state.speaker?.label ?? (ringing ? 'Waiting for them to pick up' : 'Connected · Listening…');
  const size = Math.max(140, Math.min(200, Math.round(height * 0.23)));

  const instruct = () => layer.openSheet(close => (
    <InstructSheet asst={asst} close={close} onSend={text => {
      close();
      act(taskAction.instruct(taskId, text).then(() => layer.toast(`${asst} will bring it up`, 'sparkle')));
    }} />
  ), { dark: true });

  const takeOver = () => layer.openSheet(close => (
    <View>
      <Grab dark />
      <SheetTitle dark>Join this call?</SheetTitle>
      <SheetSub dark>{`${asst} will say “One moment, connecting you to ${user},” then stay quiet and keep taking notes.`}</SheetSub>
      <Btn kind="ai" icon="join" iconSize={20} label="Join the call" testID="join" style={{ marginTop: 22 }} onPress={() => { close(); stopVoiceQueue(); act(taskAction.takeover(taskId)); }} />
      <CancelBtn dark label="Not now" onPress={close} />
    </View>
  ), { dark: true });

  return (
    <View style={{ flex: 1, paddingTop: top }}>
      <View style={{ flex: 1, paddingTop: 4, paddingHorizontal: 20, paddingBottom: 22 }}>
        <LiveGlow mode={mode} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', height: 34 }}>
          <RecPill />
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
            <Icon name="sparkle" size={14} color={night.orbAi} />
            <Txt s={13} w={500} tabular color={night.orbAi}>{`${asst} is calling for you`}</Txt>
          </View>
        </View>
        <View style={{ alignItems: 'center', marginTop: 10 }}>
          <Txt f="display" w={600} s={26} lh={1.15} ls={-0.02} align="center" accessibilityRole="header">{name}</Txt>
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8, marginTop: 4 }}>
            <Txt s={14} tabular color={night.nightMuted} testID="live-status">{status}</Txt>
            <Txt s={14} color={night.nightMuted}>·</Txt>
            <Txt s={14} color={night.nightInk}>{LANG[lang].native}</Txt>
          </View>
        </View>
        <View style={{ alignItems: 'center', marginTop: 2 }}>
          <Orb size={size} mode={mode} rings={ringing} speaking={(streaming && !ended) || youPulse}
            target={ended ? 0.05 : ringing ? 0.08 : tookOver ? 0.16 : streaming ? 0.22 : 0.1} />
          <View style={{ height: 20, marginTop: -6 }}>
            <Txt s={13} w={600} ls={0.02} lh={20 / 13} color={ended ? night.nightMuted : tookOver ? night.orbYou : speakerColor(who)} accessibilityLiveRegion="polite">{speakerLabel}</Txt>
          </View>
        </View>
        <ScrollView ref={goalsRef} horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 12, marginHorizontal: -20, flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }} accessibilityLabel="Goals for this call"
          onLayout={e => { goalsW.current = e.nativeEvent.layout.width; }}>
          {goals.map(g => (
            <View key={g.index} onLayout={e => { chipBox.current[g.index] = e.nativeEvent.layout; }}>
              <GoalChip g={g} />
            </View>
          ))}
        </ScrollView>
        <View style={{ flex: 1, minHeight: 0, marginTop: 14 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, minHeight: 28 }}>
            <Txt s={12} w={600} ls={0.07} upper color={night.nightMuted}>Live transcript</Txt>
            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
              {isMicSupported() && !state.realCall && !ended && !tookOver && !ringing ? (
                <Press onPress={toggleMic} accessibilityLabel={micState === 'recording' ? 'Stop speaking' : 'Speak into call mic'} testID="mic-speak"
                  style={{
                    height: 28, paddingHorizontal: 10, borderRadius: 999, borderWidth: 1, flexDirection: 'row', gap: 5, alignItems: 'center',
                    borderColor: micState === 'recording' ? night.orbAi : night.nightLine,
                    backgroundColor: micState === 'recording' ? night.orbAi : 'transparent',
                  }}>
                  <Icon name="mic" size={13} color={micState === 'recording' ? night.onAi : night.nightInk} />
                  <Txt s={12} w={600} color={micState === 'recording' ? night.onAi : night.nightInk}>
                    {micState === 'recording' ? 'Send voice' : micState === 'sending' ? 'Sending…' : 'Speak'}
                  </Txt>
                </Press>
              ) : null}
              {lang !== 'en' ? (
                <Press onPress={() => setShowTr(v => !v)} accessibilityState={{ selected: showTr }} testID="tr-toggle"
                  style={{ height: 28, paddingHorizontal: 10, borderRadius: 999, borderWidth: 1, borderColor: night.nightLine, flexDirection: 'row', gap: 6, alignItems: 'center', backgroundColor: showTr ? night.night3 : 'transparent' }}>
                  <Icon name="translate" size={14} color={showTr ? night.nightInk : night.nightMuted} />
                  <Txt s={12} color={showTr ? night.nightInk : night.nightMuted}>English</Txt>
                </Press>
              ) : null}
            </View>
          </View>
          {listenOn ? (
            state.items.length === 0 && !ended ? (
              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 }}>
                <Txt s={13} color={night.nightMuted} align="center" testID="live-waiting">
                  {ringing ? 'Dialing… live transcript appears once they pick up' : 'Connected · live transcript will appear as they speak'}
                </Txt>
              </View>
            ) : (
              <LiveTranscript items={state.items} showTr={showTr} nameFor={(w, n) => (w === 'cm' ? asst : w === 'you' ? 'You' : n || name)} testID="live-tx" />
            )
          ) : (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              <Txt s={14} color={night.nightMuted} testID="live-hidden">Live text is hidden</Txt>
            </View>
          )}
        </View>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
          <CallBtn icon="calls" label={listenOn ? 'Live text' : 'Text off'} pressed={listenOn} disabled={ended} testID="cb-listen" onPress={() => {
            const on = !listenOn;
            setListening(on);
            layer.toast(on ? 'Live text transcript shown' : 'Live text hidden on your phone', 'calls');
            act(taskAction.listen(taskId, on));
          }} />
          <CallBtn icon="msg" label="Instruct" disabled={ended || ending || tookOver} onPress={instruct} testID="cb-instruct" />
          <CallBtn icon="join" label="Take over" disabled={ended || ending || tookOver || ringing} onPress={takeOver} testID="cb-take" />
          <CallBtn
            icon="phoneoff"
            iconSize={24}
            label={ringing ? 'Cancel' : ending ? 'Ending…' : 'End call'}
            end
            disabled={ended || ending}
            refBox={endRef}
            testID="cb-end"
            onPress={() => {
              if (ending || ended) return;
              setEnding(true);
              stopVoiceQueue();
              taskAction.end(taskId).catch(e => {
                setEnding(false);
                layer.toast(errorText(e), 'alert');
              });
            }}
          />
        </View>
        {ended || state.wrapup || ending ? (
          <WrapUp
            title={voiceWaiting ? 'Playing call audio' : state.wrapup ?? (ending && !wasConnected ? 'Cancelling call' : ending ? 'Ending call' : 'Writing your summary')}
            sub={voiceWaiting ? `${asst} is finishing what ${name || 'they'} said` : ending && !wasConnected ? 'Stopping the ring…' : `${asst} is noting what ${name} said`}
            spinner={<Spinner />}
            action={voiceWaiting ? { label: 'Skip', testID: 'wrapup-skip', onPress: stopVoiceQueue } : undefined}
          />
        ) : null}
      </View>
    </View>
  );
}

function InstructSheet({ asst, onSend, close }: { asst: string; onSend: (t: string) => void; close: () => void }) {
  const [v, setV] = useState('');
  const ref = useRef<TextInputRef>(null);
  useEffect(() => { const t = setTimeout(() => ref.current?.focus(), 300); return () => clearTimeout(t); }, []);
  const send = (s: string) => { if (s.trim()) onSend(s.trim()); };
  return (
    <View>
      <Grab dark />
      <SheetTitle dark>{`Tell ${asst} what to do`}</SheetTitle>
      <SheetSub dark>{`${asst} works this into the conversation without interrupting.`}</SheetSub>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
        {['Also ask the price', 'Ask them to call back at 6', 'Wrap up politely'].map(s => (
          <Press key={s} onPress={() => send(s)} style={{ height: 38, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: night.nightLine, justifyContent: 'center' }}>
            <Txt s={14} lh={1.3} color={night.nightInk}>{s}</Txt>
          </Press>
        ))}
      </View>
      <ReplyInput inputRef={ref} value={v} onChange={setV} onSubmit={() => send(v)} placeholder="Type an instruction" label="Instruction" sendLabel="Send instruction" />
      <CancelBtn dark onPress={close} />
    </View>
  );
}

/** `.instr-row`: night input + voice-to-text mic + marigold send button. */
export function ReplyInput({ inputRef, value, onChange, onSubmit, placeholder, label, sendLabel, style }: {
  inputRef?: React.Ref<TextInputRef>; value: string; onChange: (v: string) => void; onSubmit: () => void;
  placeholder: string; label: string; sendLabel: string; style?: object;
}) {
  const layer = useLayer();
  const micPerm = useMicPermission();
  const mic = useVoiceDictation({
    onTranscript: text => onChange((value.trim() ? `${value.trim()} ${text}` : text).slice(0, 200)),
    onError: msg => layer.toast(msg, 'mic'),
    confirmPermission: micPerm.confirmPermission,
    onPermissionDenied: micPerm.onPermissionDenied,
  });
  return (
    <View style={[{ flexDirection: 'row', gap: 8, marginTop: 14 }, style]}>
      <View style={{
        flex: 1, minWidth: 0, height: 50, borderRadius: 16, borderWidth: 1,
        borderColor: mic.state === 'recording' ? night.orbAi : night.nightLine, backgroundColor: night.night3,
        flexDirection: 'row', alignItems: 'center', paddingLeft: 14, paddingRight: mic.supported ? 6 : 14, gap: 4,
      }}>
        <TextInput
          ref={inputRef}
          testID="reply-input"
          value={value}
          onChangeText={onChange}
          onSubmitEditing={onSubmit}
          returnKeyType="send"
          underlineColorAndroid="transparent"
          placeholder={mic.state === 'recording' ? 'Listening… tap mic to stop' : mic.state === 'transcribing' ? 'Transcribing…' : placeholder}
          placeholderTextColor={night.nightMuted}
          accessibilityLabel={label}
          maxLength={200}
          style={{
            flex: 1, minWidth: 0, height: 48, color: night.nightInk, fontSize: 15,
            fontFamily: isWeb ? webStack('body', 400) : familyFor('body', 400), outlineStyle: 'none',
          } as object}
        />
        {mic.supported ? (
          <Press
            testID="reply-mic"
            accessibilityLabel={mic.state === 'recording' ? 'Stop dictating' : 'Dictate by voice'}
            onPress={() => { void mic.toggle(); }}
            disabled={mic.state === 'transcribing'}
            scaleTo={0.94}
            style={{
              width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
              backgroundColor: mic.state === 'recording' ? night.orbDanger : 'transparent',
              opacity: mic.state === 'transcribing' ? 0.65 : 1,
            }}
          >
            <Icon name="mic" size={18} color={mic.state === 'recording' ? '#fff' : night.nightMuted} />
          </Press>
        ) : null}
      </View>
      <Press accessibilityLabel={sendLabel} onPress={onSubmit} scaleTo={0.94}
        style={{ width: 50, height: 50, borderRadius: 16, backgroundColor: night.orbAi, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="send" color={night.onAi} />
      </Press>
    </View>
  );
}
