import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { assistantNameOf } from '@callmate/shared';
import { Rise } from '@/components/Rise';
import { Txt } from '@/components/Txt';
import { Btn, Card, Group, SecLabel } from '@/components/ui';
import { Pad, TabScreen } from '@/components/layout';
import { useLayer } from '@/layer/LayerContext';
import { useNav } from '@/nav/NavContext';
import { hexA, useTheme } from '@/theme';
import { CSS_SPRING, ms, useMotionK } from '@/theme/motion';
import { useMe, useSpamStats } from '@/lib/api/queries';
import { ListRow } from '@/features/calls/CallRow';

const GROW = { from: { transform: [{ scaleY: 0 }] }, to: { transform: [{ scaleY: 1 }] } };

export function SpamScreen() {
  const { c } = useTheme();
  const nav = useNav();
  const layer = useLayer();
  const me = useMe();
  const stats = useSpamStats();
  const asst = assistantNameOf(me.data?.settings);
  const d = stats.data;
  return (
    <TabScreen title="Spam shield">
      <Pad>
        <Rise>
          <Card r={24} style={{ marginTop: 10, padding: 18, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16 }}>
            <View>
              <Txt f="display" w={600} s={48} lh={1} ls={-0.03} tabular testID="spam-total">{d ? String(d.total) : '–'}</Txt>
              <Txt s={13} color={c.muted} style={{ marginTop: 6, maxWidth: 120 }}>calls blocked this week</Txt>
            </View>
            {d ? <Bars week={d.week} labels={d.weekLabels} today={d.todayIndex} /> : <View style={{ height: 104 }} />}
          </Card>
        </Rise>
        <SecLabel label="By category" />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(d?.byCategory ?? []).slice(0, 3).map((cat, i) => (
            <Rise key={cat.category} i={i + 1} style={{ flex: 1 }}>
              <Card r={18} style={{ padding: 12, flex: 1 }}>
                <Txt f="display" w={600} s={22} tabular>{String(cat.count)}</Txt>
                <Txt s={12} lh={1.3} color={c.muted}>{cat.label}</Txt>
              </Card>
            </Rise>
          ))}
        </View>
        <SecLabel label="Recently blocked" />
        <Group>
          {(d?.recent ?? []).map((call, i, arr) => (
            <ListRow key={call.id} call={call} i={i + 3} last={i === arr.length - 1} asst={asst} onOpen={() => nav.go('detail', { id: call.id })} />
          ))}
          {d && !d.recent.length ? <View style={{ paddingVertical: 28, paddingHorizontal: 16 }}><Txt align="center" color={c.muted}>Nothing blocked yet.</Txt></View> : null}
        </Group>
        <Rise i={6} style={{ marginTop: 14, borderRadius: 22, padding: 16, backgroundColor: c.brandSoft, gap: 6 }}>
          <Txt f="display" w={600} s={16}>Cut promotional calls at the source</Txt>
          <Txt s={13} color={c.muted}>{`Register your number on India’s national Do Not Disturb register (NCPR). ${asst} still screens anything that gets through.`}</Txt>
          <Btn label="Show me how" style={{ alignSelf: 'flex-start', marginTop: 6 }} onPress={() => layer.toast('Opens the DND registration guide', 'shield')} />
        </Rise>
      </Pad>
    </TabScreen>
  );
}

function Bars({ week, labels, today }: { week: number[]; labels: string[]; today: number }) {
  const { c } = useTheme();
  const K = useMotionK();
  const max = Math.max(...week, 1);
  return (
    <View accessibilityRole="image" accessibilityLabel={`Blocked calls per day this week: ${week.join(', ')}`} style={{ flexDirection: 'row', gap: 6, height: 104, alignItems: 'flex-end' }}>
      {week.map((v, i) => {
        const isToday = i === today;
        return (
          <View key={i} style={{ width: 18, height: '100%', alignItems: 'center', justifyContent: 'flex-end', gap: 4 }}>
            <Txt s={10} lh={1.5} tabular color={c.muted}>{String(v)}</Txt>
            <Animated.View style={{
              width: '100%', borderRadius: 6, height: Math.max(3, (v / max) * 64),
              backgroundColor: isToday ? c.danger : hexA(c.danger, 0.45), transformOrigin: 'bottom',
              animationName: GROW, animationDuration: ms(700 * K), animationDelay: ms(i * 50 * K), animationTimingFunction: CSS_SPRING, animationFillMode: 'both',
            }} />
            <Txt s={10} lh={1.5} w={isToday ? 700 : 400} color={isToday ? c.ink : c.muted}>{labels[i] ?? ''}</Txt>
          </View>
        );
      })}
    </View>
  );
}
