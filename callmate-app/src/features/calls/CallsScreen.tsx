import { useRef, useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { assistantNameOf, dayGroup, LANG, type CallSummary } from '@callmate/shared';
import { Icon } from '@/components/Icon';
import { Press } from '@/components/Press';
import { Txt } from '@/components/Txt';
import { Group, IconBtn, SecLabel } from '@/components/ui';
import { Pad, TabScreen } from '@/components/layout';
import { useNav } from '@/nav/NavContext';
import type { ScreenParams } from '@/nav/types';
import { geminiHeader, isWeb, useTheme } from '@/theme';
import { familyFor, webStack } from '@/theme/fonts';
import { ms, useMotionK } from '@/theme/motion';
import { useCalls, useMe } from '@/lib/api/queries';
import type { TextInputRef } from '@/lib/refs';
import { ListRow } from './CallRow';

type Filter = 'all' | 'in' | 'out' | 'spam';

export function groupCalls(items: CallSummary[], now = new Date()): { group: string; calls: CallSummary[] }[] {
  const out: { group: string; calls: CallSummary[] }[] = [];
  for (const call of items) {
    const g = dayGroup(call.startedAt, now);
    const last = out[out.length - 1];
    if (last?.group === g) last.calls.push(call); else out.push({ group: g, calls: [call] });
  }
  return out;
}

export function CallsScreen({ params }: { params: ScreenParams }) {
  const { c } = useTheme();
  const nav = useNav();
  const calls = useCalls();
  const me = useMe();
  const asst = assistantNameOf(me.data?.settings);
  const [f, setF] = useState<Filter>(params.filter ?? 'all');
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const searchRef = useRef<TextInputRef>(null);

  const q = query.trim().toLowerCase();
  const items = (calls.data?.items ?? []).filter(x => {
    if (f !== 'all' && x.kind !== f) return false;
    if (!q) return true;
    const langName = LANG[x.language]?.name?.toLowerCase() ?? '';
    return x.name.toLowerCase().includes(q)
      || x.numberDisplay.toLowerCase().includes(q)
      || x.summary.toLowerCase().includes(q)
      || langName.includes(q);
  });
  const groups = groupCalls(items);
  let n = 0;

  const toggleSearch = () => {
    if (searching) {
      setSearching(false);
      setQuery('');
    } else {
      setSearching(true);
      setTimeout(() => searchRef.current?.focus(), 60);
    }
  };

  return (
    <TabScreen
      title="Calls"
      right={<IconBtn icon={searching ? 'x' : 'search'} label={searching ? 'Close search' : 'Search calls'} glass onPress={toggleSearch} testID="calls-search-btn" />}
    >
      {searching ? (
        <View style={{ paddingHorizontal: 20, paddingBottom: 8 }}>
          <View style={{
            height: 44, borderRadius: 16, backgroundColor: geminiHeader.glass,
            borderWidth: 1, borderColor: geminiHeader.glassBorder,
            flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 8,
          }}>
            <Icon name="search" size={16} color={geminiHeader.muted} />
            <TextInput
              ref={searchRef}
              testID="calls-search-input"
              value={query}
              onChangeText={setQuery}
              placeholder="Search name, number, or summary"
              placeholderTextColor={geminiHeader.muted}
              underlineColorAndroid="transparent"
              accessibilityLabel="Search calls"
              style={{
                flex: 1, height: '100%', fontSize: 15, color: geminiHeader.ink,
                fontFamily: isWeb ? webStack('body', 400) : familyFor('body', 400), outlineStyle: 'none',
              } as object}
            />
            {query ? (
              <Press onPress={() => setQuery('')} hitSlop={8} accessibilityLabel="Clear search">
                <Icon name="x" size={15} color={geminiHeader.muted} />
              </Press>
            ) : null}
          </View>
        </View>
      ) : null}
      <FilterBar
        value={f}
        onChange={setF}
        counts={calls.data?.counts}
        options={[['all', 'All'], ['in', 'Screened'], ['out', `By ${asst}`], ['spam', 'Blocked']]}
      />
      <Pad>
        {groups.map(g => (
          <View key={g.group}>
            <SecLabel label={g.group} />
            <Group>
              {g.calls.map((call, i) => (
                <ListRow key={call.id} call={call} i={n++} last={i === g.calls.length - 1} asst={asst} onOpen={() => nav.go('detail', { id: call.id })} />
              ))}
            </Group>
          </View>
        ))}
        {calls.data && !groups.length ? (
          <View style={{ paddingVertical: 28, paddingHorizontal: 16 }}>
            <Txt align="center" color={c.muted}>{q ? 'No matching calls.' : 'No calls here yet.'}</Txt>
          </View>
        ) : null}
      </Pad>
    </TabScreen>
  );
}

export function FilterBar({ value, onChange, counts, options }: {
  value: Filter; onChange: (f: Filter) => void; counts?: Record<Filter, number>; options: [Filter, string][];
}) {
  const K = useMotionK();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 6, paddingHorizontal: 20, paddingBottom: 4 }} accessibilityRole="tablist">
      {options.map(([k, label]) => {
        const on = k === value;
        return (
          <Press key={k} testID={`filter-${k}`} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(k)}>
            <Animated.View style={{
              height: 36, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, flexDirection: 'row', gap: 6, alignItems: 'center',
              borderColor: on ? geminiHeader.ink : geminiHeader.chipBorder,
              backgroundColor: on ? geminiHeader.ink : geminiHeader.chipBg,
              boxShadow: on ? geminiHeader.chipShadow : undefined,
              transitionProperty: ['backgroundColor', 'borderColor'], transitionDuration: ms(200 * K),
            }}>
              <Txt s={14} w={on ? 600 : 500} lh={1.3} color={on ? geminiHeader.chipActiveInk : geminiHeader.ink}>{label}</Txt>
              <Txt s={12} w={500} lh={1.3} tabular color={on ? geminiHeader.chipActiveInk : geminiHeader.ink} style={{ opacity: on ? 0.72 : 0.8 }} testID={`count-${k}`}>{counts ? String(counts[k]) : ''}</Txt>
            </Animated.View>
          </Press>
        );
      })}
    </ScrollView>
  );
}
