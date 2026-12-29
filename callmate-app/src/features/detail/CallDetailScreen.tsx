import { useEffect, useRef, useState } from 'react';
import { Linking, Platform, Share, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useQueryClient } from '@tanstack/react-query';
import {
  assistantNameOf, dayGroup, fmtDuration, fmtTime, formatWhatsAppDigest, LANG, type CallDetail,
} from '@callmate/shared';
import { DoneCheck } from '@/components/DrawPath';
import { Icon } from '@/components/Icon';
import { Press } from '@/components/Press';
import { Rise } from '@/components/Rise';
import { Txt } from '@/components/Txt';
import { Btn, Card, Dots, Group, IconBtn, SecLabel } from '@/components/ui';
import { Fine, Pad, ScreenScroll, SubHead } from '@/components/layout';
import { useLayer } from '@/layer/LayerContext';
import { useNav } from '@/nav/NavContext';
import type { ScreenParams } from '@/nav/types';
import { useTheme } from '@/theme';
import { ms, useMotionK } from '@/theme/motion';
import { errorText } from '@/lib/api/client';
import {
  blockNumber, invalidateCallData, invalidateContacts, patchContactMemory,
  patchFollowUp, qk, sendFeedback, unblockNumber, useCall, useMe, useTranscript,
} from '@/lib/api/queries';
import { isWebAudioSupported, playAuthAudio, type AuthAudioPlayer } from '@/lib/voice';
import { CallbackCardRow, useCallbackActions } from '@/features/callbacks/CallbackSheets';
import { KIND } from '@/features/calls/CallRow';
import { Bubble, SysBubble } from './Bubble';

async function copyTextCrossPlatform(text: string): Promise<boolean> {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.opacity = '0';
    document.body.appendChild(field);
    field.select();
    try {
      return document.execCommand('copy');
    } finally {
      field.remove();
    }
  }
  await Share.share({ message: text });
  return true;
}

export function CallDetailScreen({ params }: { params: ScreenParams }) {
  const { c } = useTheme();
  const nav = useNav();
  const layer = useLayer();
  const qc = useQueryClient();
  const id = params.id ?? '';
  const call = useCall(id);
  const tx = useTranscript(id);
  const me = useMe();
  const cbActions = useCallbackActions();
  const asst = assistantNameOf(me.data?.settings);
  const d = call.data;

  if (!d) {
    return (
      <ScreenScroll>
        <SubHead title={call.isError ? 'Call not found' : 'Call summary'} />
        <Pad>
          {call.isError ? (
            <Card r={22} style={{ marginTop: 12, padding: 24, alignItems: 'center', gap: 8 }}>
              <Icon name="alert" size={24} color={c.danger} />
              <Txt s={14} color={c.muted} align="center">{errorText(call.error)}</Txt>
            </Card>
          ) : (
            <Card r={22} style={{ marginTop: 12, padding: 28, alignItems: 'center', gap: 12 }}>
              <Dots color={c.brand} />
              <Txt s={14} color={c.muted}>Loading call summary…</Txt>
            </Card>
          )}
        </Pad>
      </ScreenScroll>
    );
  }

  const k = KIND[d.kind];
  const langName = LANG[d.language]?.name ?? d.language;
  const setCall = (next: CallDetail) => qc.setQueryData(qk.call(id), next);

  const block = async (on: boolean) => {
    try {
      if (on) await blockNumber(d.number); else await unblockNumber(d.number);
      setCall({ ...d, blocked: on });
      layer.toast(`${d.numberDisplay} ${on ? 'blocked' : 'unblocked'}`, on ? 'ban' : 'check');
      invalidateCallData(qc);
    } catch (e) { layer.toast(errorText(e), 'alert'); }
  };

  const digestText = formatWhatsAppDigest({
    name: d.name,
    numberDisplay: d.numberDisplay,
    kind: d.kind,
    startedAt: d.startedAt,
    durationSec: d.durationSec,
    languageName: langName,
    summary: d.summary,
    points: d.points,
    followUps: d.followUps,
    assistantName: asst,
  });

  const copyDigest = async () => {
    try {
      await copyTextCrossPlatform(digestText);
      layer.toast('Summary copied for WhatsApp', 'copy');
    } catch {
      layer.toast('Could not copy summary', 'alert');
    }
  };

  const shareWhatsApp = async () => {
    const url = `https://wa.me/?text=${encodeURIComponent(digestText)}`;
    try {
      if (Platform.OS === 'web') {
        await copyTextCrossPlatform(digestText);
        if (typeof window !== 'undefined') window.open(url, '_blank', 'noopener,noreferrer');
        layer.toast('Opening WhatsApp with summary', 'share');
      } else {
        const canOpen = await Linking.canOpenURL(url);
        if (canOpen) await Linking.openURL(url);
        else await Share.share({ message: digestText });
      }
    } catch {
      await Share.share({ message: digestText }).catch(() => {});
    }
  };

  const callCallbacks = d.callbacks ?? [];
  const suggestedCallbacks = callCallbacks.filter(cb => cb.status === 'SUGGESTED');
  const suggestedMems = d.suggestedMemories ?? [];

  return (
    <ScreenScroll>
      <SubHead
        title={d.name}
        right={d.contactId ? (
          <IconBtn icon="book" label="Contact memory & timeline" onPress={() => nav.go('contact', { contactId: d.contactId! })} />
        ) : undefined}
      />
      <Pad>
        {params.fresh ? (
          <Rise style={{ flexDirection: 'row', gap: 12, alignItems: 'center', padding: 14, borderRadius: 18, backgroundColor: c.themSoft, marginBottom: 14 }}>
            <DoneCheck fill={c.them} stroke={c.surface} />
            <View>
              <Txt w={700}>{d.kind === 'spam' ? 'Blocked and reported' : 'Call complete'}</Txt>
              <Txt s={13} color={c.muted}>{`${asst} wrote this summary for you`}</Txt>
            </View>
          </Rise>
        ) : null}

        {/* Smart Callback Suggestion Banner */}
        {suggestedCallbacks.length > 0 ? (
          <Rise>
            <Card r={20} style={{ marginBottom: 14, overflow: 'hidden', backgroundColor: c.aiSoft }} testID="callback-suggestion-banner">
              <View style={{ paddingHorizontal: 14, paddingTop: 12, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name="cal" size={15} color={c.aiText} />
                <Txt s={12} w={700} upper color={c.aiText}>Callback detected in transcript</Txt>
              </View>
              {suggestedCallbacks.map((cb, idx) => (
                <CallbackCardRow
                  key={cb.id}
                  cb={cb}
                  onTrigger={cbActions.openTriggerConfirm}
                  onConfirmRemind={cbActions.quickConfirmRemind}
                  onPreconfirm={cbActions.openPreconfirm}
                  onReschedule={cbActions.openReschedule}
                  onCancel={cbActions.quickCancel}
                  last={idx === suggestedCallbacks.length - 1}
                />
              ))}
            </Card>
          </Rise>
        ) : null}

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 6, columnGap: 8, alignItems: 'center', marginTop: 4 }}>
          <View style={{ height: 26, paddingHorizontal: 10, borderRadius: 999, backgroundColor: k.soft(c), flexDirection: 'row', gap: 5, alignItems: 'center' }}>
            <Icon name={k.icon} size={13} color={k.color(c)} />
            <Txt s={12} w={600} lh={1.2} color={k.color(c)}>{k.label(asst)}</Txt>
          </View>
          {[`${dayGroup(d.startedAt)}, ${fmtTime(d.startedAt)}`, '·', fmtDuration(d.durationSec), '·', langName].map((t, i) => (
            <Txt key={i} s={13} tabular color={c.muted}>{t}</Txt>
          ))}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 }}>
          <Txt f="mono" s={13} color={c.muted}>{d.numberDisplay}</Txt>
          {d.contactId ? (
            <Press onPress={() => nav.go('contact', { contactId: d.contactId! })} hitSlop={8}>
              <Txt s={13} w={600} color={c.brandText}>View memory & timeline →</Txt>
            </Press>
          ) : null}
        </View>

        <Rise i={1}>
          <Card r={24} style={{ marginTop: 16, padding: 18 }}>
            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
              <Icon name="sparkle" size={15} color={c.aiText} />
              <Txt s={12} w={700} ls={0.08} upper color={c.aiText}>Summary</Txt>
            </View>
            <Txt f="display" w={500} s={20} lh={1.35} ls={-0.01} balance="pretty" style={{ marginTop: 8 }} testID="outcome">{d.summary}</Txt>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14 }}>
              <Btn sm testID="copy-digest-btn" kind="soft" icon="copy" label="Copy" style={{ flex: 1, paddingHorizontal: 10 }} onPress={() => { void copyDigest(); }} />
              <Btn sm testID="share-wa-btn" kind="soft" icon="share" label="WhatsApp" style={{ flex: 1, paddingHorizontal: 10 }} onPress={() => { void shareWhatsApp(); }} />
              {d.kind !== 'spam' ? (
                <Btn sm kind="soft" icon="cal" label="Callback" style={{ flex: 1, paddingHorizontal: 10 }} onPress={() => cbActions.openSchedule({ targetName: d.name, targetPhone: d.number, sourceCallId: d.id })} />
              ) : null}
            </View>
          </Card>
        </Rise>

        <SecLabel label={d.kind === 'out' ? 'What was asked' : 'What happened'} />
        <Rise i={2}>
          <Group r={20}>
            {d.points.map((p, i) => (
              <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 16, paddingVertical: 13, paddingHorizontal: 16, borderBottomWidth: i < d.points.length - 1 ? 1 : 0, borderBottomColor: c.line }}>
                <Txt s={14} color={c.muted}>{p.label}</Txt>
                <Txt s={14} w={600} align="right" style={{ flexShrink: 1 }}>{p.value}</Txt>
              </View>
            ))}
          </Group>
        </Rise>

        {/* AI-Suggested Contact Memories from this call */}
        {suggestedMems.length > 0 && d.contactId ? (
          <>
            <SecLabel label="Suggested contact memories" />
            <View style={{ gap: 8 }}>
              {suggestedMems.map(m => (
                <Card key={m.id} r={18} style={{ padding: 14, backgroundColor: c.aiSoft, gap: 10 }}>
                  <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
                    <Icon name="sparkle" size={16} color={c.aiText} />
                    <Txt s={14} w={500} style={{ flex: 1 }}>{m.fact}</Txt>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Btn
                      icon="check"
                      label="Save to contact"
                      onPress={async () => {
                        await patchContactMemory(d.contactId!, m.id, { status: 'SAVED' });
                        setCall({ ...d, suggestedMemories: suggestedMems.filter(x => x.id !== m.id) });
                        invalidateContacts(qc, d.contactId!);
                        layer.toast('Memory saved to contact', 'check');
                      }}
                    />
                    <Btn
                      kind="soft"
                      label="Dismiss"
                      onPress={async () => {
                        await patchContactMemory(d.contactId!, m.id, { status: 'DISMISSED' });
                        setCall({ ...d, suggestedMemories: suggestedMems.filter(x => x.id !== m.id) });
                        invalidateContacts(qc, d.contactId!);
                        layer.toast('Suggestion dismissed', 'x');
                      }}
                    />
                  </View>
                </Card>
              ))}
            </View>
          </>
        ) : null}

        {d.followUps.length ? (
          <>
            <SecLabel label="Follow-ups" />
            <View style={{ gap: 8 }}>
              {d.followUps.map(f => <FollowUp key={f.id} text={f.text} done={f.done} onDone={async () => {
                setCall({ ...d, followUps: d.followUps.map(x => (x.id === f.id ? { ...x, done: true } : x)) });
                layer.toast('Added: ' + f.text, 'cal');
                try { await patchFollowUp(d.id, f.id, true); } catch (e) { layer.toast(errorText(e), 'alert'); }
              }} />)}
            </View>
          </>
        ) : null}
        {me.data?.settings.keepAudio && d.kind !== 'spam' && d.hasAudio ? (
          <>
            <SecLabel label="Recording" />
            <Player id={d.id} total={d.durationSec} />
            <Fine>{`Audio is deleted after 7 days. The transcript is kept for ${me.data.settings.retentionDays} days.`}</Fine>
            {(me.data.plan?.planId ?? 'starter') === 'starter' ? (
              <Press
                testID="detail-upgrade-nudge"
                onPress={() => nav.go('upgrade', { focusPlan: 'pro' }, { t: 'up' })}
                style={{
                  marginTop: 10,
                  paddingVertical: 9,
                  paddingHorizontal: 13,
                  borderRadius: 14,
                  backgroundColor: c.aiSoft,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                  <Icon name="crown" size={14} color={c.aiText} />
                  <Txt s={12} w={600} color={c.aiText} numberOfLines={1}>
                    Keep transcripts for 90 days & unlock 300 AI mins with Pro Gold
                  </Txt>
                </View>
                <Icon name="chev" size={14} color={c.aiText} />
              </Press>
            ) : null}
          </>
        ) : null}
        <SecLabel label="Transcript" right={<Txt s={12} w={500} color={c.muted}>{`${langName}${d.language !== 'en' ? ' · with English' : ''}`}</Txt>} />
        <View style={{ gap: 10 }} testID="transcript">
          {(tx.data?.lines ?? []).map((l, i) => l.who === 'sys'
            ? <SysBubble key={i} text={l.text} />
            : (
              <Bubble key={i} who={l.who} label={l.who === 'cm' ? asst : l.who === 'you' ? 'You' : l.name || d.name || 'Caller'} tr={l.tr}>
                <Txt s={15} lh={1.5}>{l.text}</Txt>
              </Bubble>
            ))}
          {tx.isError ? <Txt s={13} color={c.muted}>The transcript has been deleted under your retention setting.</Txt> : null}
        </View>
        <Feedback asst={asst} value={d.feedback} onRate={async r => {
          setCall({ ...d, feedback: r });
          layer.toast(r === 'up' ? `Thanks. ${asst} will keep doing that.` : `Noted. ${asst} will do better next time.`, 'sparkle');
          try { await sendFeedback(d.id, r); } catch (e) { layer.toast(errorText(e), 'alert'); }
        }} />
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
          {d.kind === 'spam' || d.blocked ? (
            d.kind === 'spam'
              ? <Btn kind="soft" icon="ban" label={d.blocked ? 'Unblock number' : 'Block number'} style={{ flex: 1, height: 50 }} onPress={() => block(!d.blocked)} />
              : <>
                  <CallAgain asst={asst} contactId={d.contactId} onPress={() => nav.go('newcall', { contactId: d.contactId }, { t: 'up' })} />
                  <Btn kind="soft" icon="ban" label="Unblock" style={{ flex: 1, height: 50 }} onPress={() => block(false)} />
                </>
          ) : (
            <>
              <CallAgain asst={asst} contactId={d.contactId} onPress={() => nav.go('newcall', { contactId: d.contactId }, { t: 'up' })} />
              <Btn kind="soft" icon="ban" label="Block" style={{ flex: 1, height: 50 }} onPress={() => block(true)} />
            </>
          )}
        </View>
      </Pad>
    </ScreenScroll>
  );
}

const CallAgain = ({ asst, onPress }: { asst: string; contactId: string | null; onPress: () => void }) => (
  <Btn icon="phone" label={`Call via ${asst}`} style={{ flex: 1, height: 50 }} onPress={onPress} />
);

function FollowUp({ text, done, onDone }: { text: string; done: boolean; onDone: () => void }) {
  const { c } = useTheme();
  const K = useMotionK();
  return (
    <Press onPress={() => { if (!done) onDone(); }} accessibilityState={{ checked: done }} testID="followup">
      <Animated.View style={{
        flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 48, paddingVertical: 8, paddingHorizontal: 14, borderRadius: 16,
        borderWidth: 1.5, borderStyle: done ? 'solid' : 'dashed', borderColor: done ? 'transparent' : c.line,
        backgroundColor: done ? c.themSoft : 'transparent',
        transitionProperty: ['backgroundColor', 'borderColor'], transitionDuration: ms(300 * K),
      }}>
        <Icon name={done ? 'check' : 'plus'} size={18} color={done ? c.themText : c.brandText} />
        <Txt s={14} w={500} style={{ flex: 1 }}>{text}</Txt>
      </Animated.View>
    </Press>
  );
}

/** `.player`: play/pause, waveform that fills as it plays, mono clock. Uses real Sarvam WAV audio on web when available. */
function Player({ id, total }: { id: string; total: number }) {
  const { c, shadow } = useTheme();
  const [pos, setPos] = useState(0);
  const [duration, setDuration] = useState(total);
  const [playing, setPlaying] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const audioRef = useRef<AuthAudioPlayer | null>(null);

  useEffect(() => () => {
    clearInterval(timer.current);
    audioRef.current?.stop();
  }, []);

  const bars = Array.from({ length: 44 }, (_, i) => 0.25 + 0.75 * Math.abs(Math.sin(i * 1.7 + id.length) * Math.cos(i * 0.45)));

  const startTimerFallback = () => {
    let p = pos >= duration ? 0 : pos;
    setPlaying(true);
    timer.current = setInterval(() => {
      p = Math.min(duration, p + 0.1);
      setPos(p);
      if (p >= duration) { clearInterval(timer.current); setPlaying(false); }
    }, 100);
  };

  const toggle = () => {
    if (playing) {
      clearInterval(timer.current);
      audioRef.current?.pause();
      setPlaying(false);
      return;
    }
    if (audioRef.current) {
      audioRef.current.resume();
      setPlaying(true);
      return;
    }
    if (!isWebAudioSupported()) {
      startTimerFallback();
      return;
    }
    setPlaying(true);
    void playAuthAudio(`/v1/calls/${id}/audio`, {
      onDuration: sec => setDuration(Math.max(1, Math.round(sec))),
      onProgress: sec => setPos(sec),
      onEnd: () => {
        audioRef.current = null;
        setPos(0);
        setPlaying(false);
      },
      onError: () => {
        audioRef.current = null;
        startTimerFallback();
      },
    }).then(player => {
      if (player) audioRef.current = player;
    });
  };

  const k = duration ? Math.min(1, pos / duration) : 0;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 20, backgroundColor: c.surface, boxShadow: shadow }}>
      <Press accessibilityLabel={playing ? 'Pause recording' : 'Play recording'} onPress={toggle} scaleTo={0.94}
        style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.ink, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={playing ? 'pause' : 'play'} size={18} color={c.bg} />
      </Press>
      <View style={{ flex: 1, minWidth: 0, height: 36, flexDirection: 'row', alignItems: 'center', gap: 2 }} aria-hidden>
        {bars.map((v, i) => <View key={i} style={{ flex: 1, borderRadius: 2, height: `${v * 100}%`, backgroundColor: i / bars.length < k ? c.brand : c.line }} />)}
      </View>
      <Txt f="mono" s={12} tabular color={c.muted}>{`${fmtDuration(Math.floor(pos))} / ${fmtDuration(duration)}`}</Txt>
    </View>
  );
}

function Feedback({ asst, value, onRate }: { asst: string; value: 'up' | 'down' | null; onRate: (r: 'up' | 'down') => void }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 22, paddingVertical: 8, paddingRight: 8, paddingLeft: 16, borderRadius: 18, backgroundColor: c.surface2 }}>
      <Txt s={14} w={500}>{`How did ${asst} do?`}</Txt>
      <View style={{ flexDirection: 'row' }}>
        <IconBtn icon="thumb" label="Good" pressed={value === 'up'} onPress={() => onRate('up')} />
        <IconBtn icon="thumb" label="Not good" pressed={value === 'down'} onPress={() => onRate('down')} flip />
      </View>
    </View>
  );
}
