/** `.srow` variants for You & privacy and New call toggles. */
import type { ReactNode } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { Icon, type IconName } from '@/components/Icon';
import { Press } from '@/components/Press';
import { Switch } from '@/components/Switch';
import { Txt } from '@/components/Txt';
import { useTheme } from '@/theme';
import { ms, useMotionK } from '@/theme/motion';

function RowShell({ icon, title, sub, right, last, danger }: { icon: IconName; title: string; sub?: string; right?: ReactNode; last?: boolean; danger?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 16, minHeight: 62, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.line }}>
      <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: danger ? c.dangerSoft : c.surface2, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={18} color={danger ? c.danger : c.muted} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt s={15} w={500} color={danger ? c.danger : undefined}>{title}</Txt>
        {sub ? <Txt s={13} lh={1.35} color={c.muted}>{sub}</Txt> : null}
      </View>
      {right}
    </View>
  );
}

export function NavRow({ icon, title, sub, onPress, last, testID }: { icon: IconName; title: string; sub?: string; onPress: () => void; last?: boolean; testID?: string }) {
  const { c } = useTheme();
  return (
    <Press onPress={onPress} activeBg={c.surface2} testID={testID}>
      <RowShell icon={icon} title={title} sub={sub} last={last} right={<Icon name="chev" size={18} color={c.muted} />} />
    </Press>
  );
}

export function SwitchRow({ icon, title, sub, value, onChange, last, testID }: { icon: IconName; title: string; sub?: string; value: boolean; onChange: (v: boolean) => void; last?: boolean; testID?: string }) {
  return <RowShell icon={icon} title={title} sub={sub} last={last} right={<Switch testID={testID} label={title} value={value} onChange={onChange} />} />;
}

export function LockRow({ icon, title, sub, value, last }: { icon: IconName; title: string; sub?: string; value: string; last?: boolean }) {
  const { c } = useTheme();
  return (
    <RowShell icon={icon} title={title} sub={sub} last={last} right={
      <View style={{ flexDirection: 'row', gap: 5, alignItems: 'center', backgroundColor: c.aiSoft, paddingVertical: 4, paddingHorizontal: 8, borderRadius: 8 }}>
        <Icon name="lock" size={12} color={c.aiText} />
        <Txt s={12} w={600} lh={1.3} color={c.aiText}>{value}</Txt>
      </View>
    } />
  );
}

export function ActionRow({ icon, title, sub, onPress, danger, last, testID }: { icon: IconName; title: string; sub?: string; onPress: () => void; danger?: boolean; last?: boolean; testID?: string }) {
  const { c } = useTheme();
  return (
    <Press onPress={onPress} activeBg={c.surface2} testID={testID}>
      <RowShell icon={icon} title={title} sub={sub} danger={danger} last={last} />
    </Press>
  );
}

export function SegRow<T extends string | number>({ icon, title, options, value, onChange, last }: {
  icon: IconName; title: string; options: [T, string][]; value: T; onChange: (v: T) => void; last?: boolean;
}) {
  const { c, shadow } = useTheme();
  const K = useMotionK();
  return (
    <RowShell icon={icon} title={title} last={last} right={
      <View accessibilityRole="radiogroup" accessibilityLabel="Transcript retention" style={{ flexDirection: 'row', backgroundColor: c.surface2, borderRadius: 12, padding: 3 }}>
        {options.map(([v, label]) => {
          const on = v === value;
          return (
            <Press key={String(v)} testID={`seg-${v}`} onPress={() => onChange(v)} accessibilityState={{ selected: on }}>
              <Animated.View style={{
                height: 30, paddingHorizontal: 10, borderRadius: 9, justifyContent: 'center',
                backgroundColor: on ? c.surface : 'transparent', boxShadow: on ? shadow : 'none',
                transitionProperty: 'backgroundColor', transitionDuration: ms(250 * K),
              }}>
                <Txt s={13} w={600} lh={1.3} color={on ? c.ink : c.muted}>{label}</Txt>
              </Animated.View>
            </Press>
          );
        })}
      </View>
    } />
  );
}
