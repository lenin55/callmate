import { useEffect, useState } from 'react';
import { TextInput, View } from 'react-native';
import {
  assistantNameOf, canUseVoice, PLAN_BY_ID, renderOpening, VOICES, voiceName,
  type PlanId, type VoiceId,
} from '@callmate/shared';
import { Icon } from '@/components/Icon';
import { Press } from '@/components/Press';
import { StreamText, useWordStream } from '@/components/StreamText';
import { Txt } from '@/components/Txt';
import { Btn, Card, Eq, LockLine, SecLabel } from '@/components/ui';
import { Fine, FlowScreen, H1, Lead, ObHead, Pad, SubHead } from '@/components/layout';
import { Rise } from '@/components/Rise';
import { useLayer } from '@/layer/LayerContext';
import { useNav } from '@/nav/NavContext';
import type { ScreenParams } from '@/nav/types';
import { isWeb, useTheme } from '@/theme';
import { familyFor, webStack } from '@/theme/fonts';
import { errorText } from '@/lib/api/client';
import { useMe, useOpening, useSettingsPatch } from '@/lib/api/queries';
import { enqueueVoiceLine, stopVoiceQueue } from '@/lib/voice';
import { seedDraft, setDraft, useDraft } from './draft';

export function VoiceScreen({ params }: { params: ScreenParams }) {
  const { c } = useTheme();
  const nav = useNav();
  const layer = useLayer();
  const me = useMe();
  const patch = useSettingsPatch();
  const d = useDraft();
  const [playing, setPlaying] = useState<VoiceId | null>(null);
  const [run, setRun] = useState(0);

  useEffect(() => { if (params.fromPrefs && me.data) seedDraft(me.data.settings); }, [params.fromPrefs, me.data]);

  const planId: PlanId = me.data?.plan?.planId ?? 'starter';
  const activeAsstName = assistantNameOf({ voice: d.voice, assistantName: d.assistantName });
  const savedVoice = me.data?.settings.voice;
  const savedCustomName = me.data?.settings.assistantName ?? null;
  const normalizedDraftName = d.assistantName?.trim() || null;

  const opening = useOpening(d.defaultLanguage, savedVoice, savedCustomName);
  const local = renderOpening({
    lang: d.defaultLanguage,
    assistant: activeAsstName,
    displayName: me.data?.user.displayName ?? 'you',
    nativeRefs: me.data?.user.nativeRefs as never,
  });
  const line = savedVoice === d.voice && savedCustomName === normalizedDraftName && opening.data ? opening.data : local;
  const stream = useWordStream(line.text, playing != null, () => setPlaying(null));

  const select = (id: VoiceId) => {
    if (!canUseVoice(planId, id)) {
      const tier = PLAN_BY_ID[VOICES.find(v => v.id === id)?.minPlan ?? 'individual'];
      layer.toast(`${voiceName(id)} unlocks on ${tier.name} — tap Play to preview`, 'crown');
      nav.go('upgrade', { focusPlan: tier.id }, { t: 'up' });
      return;
    }
    setDraft({ voice: id });
    if (params.fromPrefs && id !== savedVoice) patch.mutate({ voice: id });
  };
  const play = (id: VoiceId) => {
    if (canUseVoice(planId, id)) {
      setDraft({ voice: id });
      if (params.fromPrefs && id !== savedVoice) patch.mutate({ voice: id });
    }
    setPlaying(id);
    setRun(r => r + 1);
    const previewAsst = assistantNameOf({ voice: id, assistantName: d.assistantName });
    const sample = renderOpening({
      lang: d.defaultLanguage,
      assistant: previewAsst,
      displayName: me.data?.user.displayName ?? 'you',
      nativeRefs: me.data?.user.nativeRefs as never,
    });
    stopVoiceQueue();
    enqueueVoiceLine({ text: sample.text, language: d.defaultLanguage, voice: id });
  };

  useEffect(() => () => { stopVoiceQueue(); }, []);

  const next = () => {
    if (!params.fromPrefs) return nav.go('perm');
    patch.mutate({ voice: d.voice, assistantName: normalizedDraftName }, {
      onSuccess: () => { layer.toast(`${activeAsstName} saved`); nav.back(); },
      onError: e => layer.toast(errorText(e), 'alert'),
    });
  };

  return (
    <FlowScreen
      header={params.fromPrefs ? <SubHead title="Voice & assistant name" /> : <ObHead step={2} />}
      footer={<Btn lg testID="voice-next" label={params.fromPrefs ? 'Save' : 'Continue'} onPress={next} />}
    >
      <Pad>
        <H1>Name &amp; voice your assistant</H1>
        <Lead>Pick a voice you like and optionally give your assistant any name callers will hear (like Jessi).</Lead>

        <SecLabel label="Assistant name callers hear (optional)" />
        <Card r={18} style={{ padding: 12, gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <TextInput
              testID="assistant-name-input"
              value={d.assistantName ?? ''}
              onChangeText={t => setDraft({ assistantName: t.slice(0, 24) })}
              placeholder={`e.g. Jessi (defaults to ${voiceName(d.voice)})`}
              placeholderTextColor={c.muted}
              maxLength={24}
              underlineColorAndroid="transparent"
              accessibilityLabel="Custom assistant name"
              style={{
                flex: 1, height: 40, paddingHorizontal: 10, borderRadius: 12,
                backgroundColor: c.surface2, color: c.ink, fontSize: 15,
                fontFamily: isWeb ? webStack('body', 500) : familyFor('body', 500), outlineStyle: 'none',
              } as object}
            />
            {d.assistantName ? (
              <Press
                testID="assistant-name-clear"
                onPress={() => setDraft({ assistantName: null })}
                style={{ paddingHorizontal: 10, height: 34, borderRadius: 10, backgroundColor: c.surface2, justifyContent: 'center' }}
              >
                <Txt s={12} w={600} color={c.muted}>Reset</Txt>
              </Press>
            ) : null}
          </View>
          <Txt s={12} color={c.muted}>
            {`Introducing as “${activeAsstName}” · voice timbre: ${voiceName(d.voice)}. Always says it’s an AI.`}
          </Txt>
        </Card>

        <SecLabel label={`Voices · ${PLAN_BY_ID[planId].name} plan`} />
        <View style={{ marginTop: 4, gap: 10 }} accessibilityRole="radiogroup" accessibilityLabel="Voice">
          {VOICES.map((v, i) => {
            const unlocked = canUseVoice(planId, v.id);
            const on = v.id === d.voice, isPlaying = playing === v.id;
            const tierBadge = unlocked ? null : PLAN_BY_ID[v.minPlan].name;
            return (
              <Rise key={v.id} i={i}>
                <Press onPress={() => select(v.id)} accessibilityRole="radio" accessibilityState={{ checked: on }} style={{
                  flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingRight: 12, paddingLeft: 14,
                  borderRadius: 20, borderWidth: 1.5,
                  borderColor: on ? c.brand : c.line,
                  backgroundColor: on ? c.brandSoft : c.surface,
                  opacity: unlocked ? 1 : 0.78,
                }}>
                  <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }}>
                    <Eq color={c.aiText} playing={isPlaying} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <Txt f="display" w={600} s={16}>{v.name}</Txt>
                      <Txt s={11} w={600} color={c.muted}>{v.gender === 'female' ? 'Female' : 'Male'}</Txt>
                      {tierBadge ? (
                        <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: c.aiSoft, flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                          <Icon name="lock" size={10} color={c.aiText} />
                          <Txt s={10} w={700} color={c.aiText}>{tierBadge}</Txt>
                        </View>
                      ) : null}
                    </View>
                    <Txt s={13} color={c.muted}>{v.desc}</Txt>
                  </View>
                  <Press
                    scaleTo={0.94}
                    accessibilityLabel={`Play a sample of ${v.name}`}
                    onPress={() => play(v.id)}
                    style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: c.ink, alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Icon name={isPlaying ? 'pause' : 'play'} size={18} color={c.bg} />
                  </Press>
                </Press>
              </Rise>
            );
          })}
        </View>
        <SecLabel label="How every call starts" />
        <View style={{ borderRadius: 20, backgroundColor: c.aiSoft, padding: 16 }}>
          <LockLine label="Always on · can’t be turned off" />
          <View style={{ minHeight: 50 }}>
            {playing
              ? <StreamText key={run} parts={stream.parts} txt={{ s: 16, lh: 1.55 }} />
              : <Txt s={16} lh={1.55} testID="opening-text">{line.text}</Txt>}
          </View>
          {line.tr ? <Txt s={13} color={c.muted} style={{ marginTop: 8 }}>{line.tr}</Txt> : null}
        </View>
        <Fine>Callers always know they’re speaking with an AI assistant before anything else is said.</Fine>
      </Pad>
    </FlowScreen>
  );
}
