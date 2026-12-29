import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { assistantNameOf, LANG, LANGUAGES, type LangId } from '@callmate/shared';
import { Btn, SecLabel } from '@/components/ui';
import { LangTile, Sel } from '@/components/Choice';
import { FlowScreen, H1, Lead, ObHead, Pad, SubHead } from '@/components/layout';
import { Rise } from '@/components/Rise';
import { useLayer } from '@/layer/LayerContext';
import { useNav } from '@/nav/NavContext';
import type { ScreenParams } from '@/nav/types';
import { errorText } from '@/lib/api/client';
import { useMe, useSettingsPatch } from '@/lib/api/queries';
import { seedDraft, setDraft, useDraft } from './draft';

export function LanguagesScreen({ params }: { params: ScreenParams }) {
  const nav = useNav();
  const layer = useLayer();
  const me = useMe();
  const patch = useSettingsPatch();
  const d = useDraft();
  const [bumps, setBumps] = useState<Record<string, number>>({});
  const asst = assistantNameOf({ voice: d.voice, assistantName: d.assistantName ?? me.data?.settings.assistantName });

  useEffect(() => { if (params.fromPrefs && me.data) seedDraft(me.data.settings); }, [params.fromPrefs, me.data]);

  const toggle = (id: LangId) => {
    const on = d.languages.includes(id);
    if (on && d.languages.length === 1) { layer.toast('Keep at least one language', 'globe'); return; }
    const languages = on ? d.languages.filter(x => x !== id) : [...d.languages, id];
    setDraft({ languages, defaultLanguage: languages.includes(d.defaultLanguage) ? d.defaultLanguage : languages[0] });
    setBumps(b => ({ ...b, [id]: (b[id] ?? 0) + 1 }));
  };

  const next = () => {
    if (!params.fromPrefs) return nav.go('voice');
    patch.mutate({ languages: d.languages, defaultLanguage: d.defaultLanguage }, {
      onSuccess: () => { layer.toast('Languages saved'); nav.back(); },
      onError: e => layer.toast(errorText(e), 'alert'),
    });
  };

  const rows: (typeof LANGUAGES)[] = [];
  for (let i = 0; i < LANGUAGES.length; i += 2) rows.push(LANGUAGES.slice(i, i + 2));

  return (
    <FlowScreen
      header={params.fromPrefs ? <SubHead title="Languages" /> : <ObHead step={1} />}
      footer={<Btn lg testID="lang-next" label={params.fromPrefs ? 'Save' : 'Continue'} onPress={next} disabled={patch.isPending} />}
    >
      <Pad>
        <H1>Which languages do your callers speak?</H1>
        <Lead>{asst} detects the caller’s language and replies in it. Pick all that apply.</Lead>
        <View style={{ marginTop: 20, gap: 10 }}>
          {rows.map((row, r) => (
            <View key={r} style={{ flexDirection: 'row', gap: 10 }}>
              {row.map((l, j) => (
                <Rise key={l.id} i={r * 2 + j} style={{ flex: 1 }}>
                  <LangTile native={l.native} name={l.name} on={d.languages.includes(l.id)} bump={bumps[l.id] ?? 0} onPress={() => toggle(l.id)} />
                </Rise>
              ))}
            </View>
          ))}
        </View>
        <SecLabel label={`Default for calls ${asst} makes`} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {d.languages.map(id => (
            <Sel key={id} label={LANG[id].native} on={id === d.defaultLanguage} onPress={() => setDraft({ defaultLanguage: id })} />
          ))}
        </View>
      </Pad>
    </FlowScreen>
  );
}
