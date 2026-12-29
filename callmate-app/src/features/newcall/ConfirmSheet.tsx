/** "Confirm this call": the only path to dialling. Shows exactly what the server will say and ask. */
import { useCallback, useRef } from 'react';
import { View } from 'react-native';
import { assistantNameOf, LANG, PLAN_BY_ID, type PlanId, type Task } from '@callmate/shared';
import { Icon } from '@/components/Icon';
import { Press } from '@/components/Press';
import { Txt } from '@/components/Txt';
import { Avatar, LockLine, Pill } from '@/components/ui';
import { CancelBtn, Grab, SheetSub, SheetTitle } from '@/layer/LayerProvider';
import { useLayer } from '@/layer/LayerContext';
import { measureOrigin, useNav } from '@/nav/NavContext';
import { gold, useTheme } from '@/theme';
import { ApiError, errorText } from '@/lib/api/client';
import { cancelTask, confirmTask, useMe } from '@/lib/api/queries';
import { HoldButton } from './HoldButton';
import type { ViewRef } from '@/lib/refs';

function CfLabel({ children }: { children: string }) {
  const { c } = useTheme();
  return <View style={{ marginTop: 20, marginBottom: 8 }}><Txt s={12} w={600} ls={0.08} upper color={c.muted}>{children}</Txt></View>;
}

export function ConfirmSheet({ task, assistant, planId = 'starter', remainingMinutes = 15, onUpgrade, onConfirmed, close }: {
  task: Task; assistant: string; planId?: PlanId; remainingMinutes?: number; onUpgrade?: () => void;
  onConfirmed: (holdMs: number, origin: Awaited<ReturnType<typeof measureOrigin>>) => void; close: () => void;
}) {
  const { c } = useTheme();
  const hold = useRef<ViewRef>(null);
  const first = task.contact.name.split(' ')[0];
  const planDef = PLAN_BY_ID[planId] ?? PLAN_BY_ID.starter;
  return (
    <View>
      <Grab />
      <SheetTitle>Confirm this call</SheetTitle>
      <SheetSub>Nothing is dialled until you hold the button.</SheetSub>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', marginTop: 18, padding: 12, borderRadius: 18, backgroundColor: c.surface2 }}>
        <Avatar hue={task.contact.hue} initials={task.contact.initials} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt s={16} w={700} numberOfLines={1}>{task.contact.name}</Txt>
          <Txt s={13} tabular color={c.muted}>{task.contact.phoneDisplay}</Txt>
        </View>
        <Pill icon="translate" label={LANG[task.language].name} />
      </View>
      <CfLabel>{`${assistant} will open with`}</CfLabel>
      <View style={{ borderRadius: 18, backgroundColor: c.aiSoft, paddingVertical: 14, paddingHorizontal: 16 }} testID="cf-opening">
        <LockLine label="Always said first · can’t be turned off" />
        <Txt s={15} lh={1.55}>{task.opening.text}</Txt>
        {task.opening.tr ? <Txt s={13} color={c.muted} style={{ marginTop: 8 }}>{task.opening.tr}</Txt> : null}
      </View>
      <CfLabel>{`Then ${assistant} will ask`}</CfLabel>
      <View>
        {task.plan.map((g, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', paddingVertical: 6 }}>
            <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>
              <Txt f="mono" s={12} lh={1.2} color={c.muted}>{String(i + 1)}</Txt>
            </View>
            <Txt s={15} style={{ flex: 1 }}>{g}</Txt>
          </View>
        ))}
      </View>
      {onUpgrade ? (
        <Press
          testID="cf-plan-pill"
          onPress={onUpgrade}
          style={{
            marginTop: 12,
            paddingVertical: 9,
            paddingHorizontal: 12,
            borderRadius: 14,
            backgroundColor: c.surface2,
            borderWidth: 1,
            borderColor: gold.borderSubtle,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
            <Icon name="crown" size={14} color={c.aiText} />
            <Txt s={12} color={c.muted} numberOfLines={1}>
              {`Uses ~1m (billed per sec) · ${remainingMinutes}m left on ${planDef.name}`}
            </Txt>
          </View>
          <Txt s={12} w={700} color={c.aiText}>{planId === 'starter' ? 'Upgrade' : 'Plans'}</Txt>
        </Press>
      ) : null}
      <HoldButton ref={hold} label={`Hold to call ${first}`} onConfirm={async ms => onConfirmed(ms, await measureOrigin(hold))} />
      <CancelBtn onPress={close} />
    </View>
  );
}

/** Opens the confirm sheet for a PLANNED task; a full hold confirms it on the server, then reveals Live. */
export function useConfirmCall() {
  const layer = useLayer();
  const nav = useNav();
  const me = useMe();
  const assistant = assistantNameOf(me.data?.settings);
  const planId = me.data?.plan?.planId ?? 'starter';
  const remainingMinutes = me.data?.plan?.remainingMinutes ?? 15;
  return useCallback((task: Task) => {
    let confirmed = false;
    layer.openSheet(close => (
      <ConfirmSheet
        task={task}
        assistant={assistant}
        planId={planId}
        remainingMinutes={remainingMinutes}
        close={close}
        onUpgrade={() => {
          close();
          nav.go('upgrade', {}, { t: 'up' });
        }}
        onConfirmed={async (holdMs, origin) => {
          try {
            confirmed = true;
            await confirmTask(task.id, task.planHash, holdMs);
            nav.go('live', { taskId: task.id }, { t: 'reveal', origin });
          } catch (e) {
            confirmed = false;
            close();
            layer.toast(e instanceof ApiError && e.code === 'PLAN_CHANGED' ? 'The plan changed. Review it again.' : errorText(e), 'alert');
          }
        }}
      />
    ), { onClose: () => { if (!confirmed) cancelTask(task.id).catch(() => {}); } });
  }, [layer, nav, assistant, planId, remainingMinutes]);
}

