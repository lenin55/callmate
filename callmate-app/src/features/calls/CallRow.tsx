/** `.crow` (Home, expandable) and `.lrow` (Calls / Spam lists). */
import { useState } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { fmtTime, LANG, type CallKind, type CallSummary } from '@callmate/shared';
import { Icon, type IconName } from '@/components/Icon';
import { Press } from '@/components/Press';
import { Txt } from '@/components/Txt';
import { Avatar } from '@/components/ui';
import { Rise } from '@/components/Rise';
import { useTheme, type ColorScheme } from '@/theme';
import { CSS_EASE, ms, useMotionK } from '@/theme/motion';

export const KIND: Record<CallKind, { label: (asst: string) => string; icon: IconName; color: (c: ColorScheme) => string; soft: (c: ColorScheme) => string }> = {
  out: { label: a => `By ${a}`, icon: 'out', color: c => c.aiText, soft: c => c.aiSoft },
  in: { label: () => 'Screened', icon: 'in', color: c => c.brandText, soft: c => c.brandSoft },
  spam: { label: () => 'Blocked', icon: 'ban', color: c => c.danger, soft: c => c.dangerSoft },
};

export function KindLine({ call, asst }: { call: CallSummary; asst: string }) {
  const { c } = useTheme();
  const k = KIND[call.kind], col = k.color(c);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 1 }}>
      <Icon name={k.icon} size={13} color={col} />
      <Txt s={12} w={600} lh={1.5} color={col}>
        {k.label(asst)}
        <Txt s={12} w={500} color={c.muted}>{` · ${LANG[call.language]?.name ?? call.language}`}</Txt>
      </Txt>
    </View>
  );
}

function RowMain({ call, asst }: { call: CallSummary; asst: string }) {
  const { c } = useTheme();
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}>
        <Txt s={15} w={600} numberOfLines={1} style={{ flex: 1 }}>{call.name}</Txt>
        <Txt s={12} tabular color={c.muted}>{fmtTime(call.startedAt)}</Txt>
      </View>
      <KindLine call={call} asst={asst} />
      <Txt s={14} lh={1.4} color={c.muted} style={{ marginTop: 3 }}>{call.summary}</Txt>
    </View>
  );
}

const FRESH = (from: string) => ({ from: { backgroundColor: from }, to: { backgroundColor: 'transparent' } });
const RISE_SM = { from: { opacity: 0, transform: [{ translateY: 14 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } };

export function HomeRow({ call, i, fresh, last, asst, onOpen }: {
  call: CallSummary; i: number; fresh?: boolean; last?: boolean; asst: string; onOpen: () => void;
}) {
  const { c } = useTheme();
  const K = useMotionK();
  const [open, setOpen] = useState(false);
  return (
    <Rise i={i} style={{ borderBottomWidth: last ? 0 : 1, borderBottomColor: c.line }}>
      <Animated.View style={fresh ? {
        animationName: FRESH(c.aiSoft), animationDuration: ms(1800 * K), animationTimingFunction: CSS_EASE, animationFillMode: 'both',
      } : null}>
        <Press
          testID={`row-${call.id}`}
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen(o => !o)}
          activeBg={c.surface2}
          style={{ flexDirection: 'row', gap: 12, paddingVertical: 14, paddingHorizontal: 16 }}
        >
          <Avatar hue={call.hue} initials={call.initials} spam={call.kind === 'spam'} />
          <RowMain call={call} asst={asst} />
        </Press>
        {open && (
          <Animated.View style={{
            marginHorizontal: 16, marginBottom: 14, padding: 12, borderRadius: 14, backgroundColor: c.surface2,
            animationName: RISE_SM, animationDuration: ms(350 * K), animationTimingFunction: CSS_EASE, animationFillMode: 'both',
          }}>
            {call.points.map(p => (
              <View key={p.label} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 3 }}>
                <Txt s={13} color={c.muted}>{p.label}</Txt>
                <Txt s={13} w={600} align="right" style={{ flexShrink: 1 }}>{p.value}</Txt>
              </View>
            ))}
            <Press onPress={onOpen} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8, alignSelf: 'flex-start' }}>
              <Txt s={13} w={600} color={c.brandText}>Open full summary</Txt>
              <Icon name="chev" size={14} color={c.brandText} />
            </Press>
          </Animated.View>
        )}
      </Animated.View>
    </Rise>
  );
}

export function ListRow({ call, i, last, asst, onOpen }: { call: CallSummary; i: number; last?: boolean; asst: string; onOpen: () => void }) {
  const { c } = useTheme();
  return (
    <Rise i={i}>
      <Press
        testID={`lrow-${call.id}`}
        onPress={onOpen}
        activeBg={c.surface2}
        style={{ flexDirection: 'row', gap: 12, paddingVertical: 14, paddingHorizontal: 16, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.line }}
      >
        <Avatar hue={call.hue} initials={call.initials} spam={call.kind === 'spam'} />
        <RowMain call={call} asst={asst} />
      </Press>
    </Rise>
  );
}
