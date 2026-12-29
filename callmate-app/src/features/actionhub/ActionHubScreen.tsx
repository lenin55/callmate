import { useState } from 'react';
import { View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { dayGroup, fmtTime } from '@callmate/shared';
import { Sel } from '@/components/Choice';
import { Icon } from '@/components/Icon';
import { Press } from '@/components/Press';
import { Rise } from '@/components/Rise';
import { Txt } from '@/components/Txt';
import { Btn, Card, Dots, Group, SecLabel } from '@/components/ui';
import { Pad, ScreenScroll, SubHead } from '@/components/layout';
import { useLayer } from '@/layer/LayerContext';
import { useNav } from '@/nav/NavContext';
import { useTheme } from '@/theme';
import { errorText } from '@/lib/api/client';
import {
  invalidateCallData, invalidateContacts, patchContactMemory, patchFollowUp, useActionHub,
} from '@/lib/api/queries';
import { CallbackCardRow, useCallbackActions } from '@/features/callbacks/CallbackSheets';

type HubFilter = 'all' | 'callbacks' | 'followups' | 'memories';

export function ActionHubScreen() {
  const { c } = useTheme();
  const nav = useNav();
  const layer = useLayer();
  const qc = useQueryClient();
  const hub = useActionHub();
  const cbActions = useCallbackActions();
  const [filter, setFilter] = useState<HubFilter>('all');

  if (hub.isPending) {
    return (
      <ScreenScroll>
        <SubHead title="Action Hub" />
        <Pad>
          <Card r={22} style={{ marginTop: 12, padding: 28, alignItems: 'center', gap: 12 }}>
            <Dots color={c.brand} />
            <Txt s={14} color={c.muted}>Loading callbacks & follow-ups…</Txt>
          </Card>
        </Pad>
      </ScreenScroll>
    );
  }

  const data = hub.data;
  const callbacks = data?.upcomingCallbacks ?? [];
  const followUps = data?.pendingFollowUps ?? [];
  const memories = data?.pendingMemories ?? [];

  const showCallbacks = filter === 'all' || filter === 'callbacks';
  const showFollowUps = filter === 'all' || filter === 'followups';
  const showMemories = filter === 'all' || filter === 'memories';

  return (
    <ScreenScroll>
      <SubHead title="Action Hub" right={<Btn sm icon="plus" label="Callback" onPress={() => cbActions.openSchedule()} />} />
      <Pad>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
          <Sel label={`All (${callbacks.length + followUps.length + memories.length})`} on={filter === 'all'} onPress={() => setFilter('all')} />
          <Sel label={`Callbacks (${callbacks.length})`} on={filter === 'callbacks'} onPress={() => setFilter('callbacks')} />
          <Sel label={`Follow-ups (${followUps.length})`} on={filter === 'followups'} onPress={() => setFilter('followups')} />
          <Sel label={`Memories (${memories.length})`} on={filter === 'memories'} onPress={() => setFilter('memories')} />
        </View>

        {showCallbacks ? (
          <Rise>
            <SecLabel label="Upcoming & suggested callbacks" action="+ Schedule" onAction={() => cbActions.openSchedule()} />
            <Group>
              {callbacks.length ? callbacks.map((cb, idx) => (
                <CallbackCardRow
                  key={cb.id}
                  cb={cb}
                  onTrigger={cbActions.openTriggerConfirm}
                  onConfirmRemind={cbActions.quickConfirmRemind}
                  onPreconfirm={cbActions.openPreconfirm}
                  onReschedule={cbActions.openReschedule}
                  onCancel={cbActions.quickCancel}
                  last={idx === callbacks.length - 1}
                />
              )) : (
                <View style={{ padding: 20 }}>
                  <Txt s={13} align="center" color={c.muted}>No upcoming callbacks.</Txt>
                </View>
              )}
            </Group>
          </Rise>
        ) : null}

        {showFollowUps ? (
          <Rise i={1}>
            <SecLabel label="Pending follow-ups across calls" />
            <Group>
              {followUps.length ? followUps.map((f, idx) => (
                <View
                  key={f.id}
                  style={{
                    padding: 14, gap: 8,
                    borderBottomWidth: idx < followUps.length - 1 ? 1 : 0, borderBottomColor: c.line,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <Press onPress={() => nav.go('detail', { id: f.callId })} style={{ flex: 1 }}>
                      <Txt s={14} w={700} numberOfLines={1}>{f.callName}</Txt>
                      <Txt s={12} color={c.muted}>{`${dayGroup(f.startedAt)}, ${fmtTime(f.startedAt)}`}</Txt>
                    </Press>
                    <Btn
                      kind="soft"
                      icon="check"
                      label="Done"
                      onPress={async () => {
                        try {
                          await patchFollowUp(f.callId, f.id, true);
                          invalidateCallData(qc);
                          layer.toast(`Completed: ${f.text}`, 'check');
                        } catch (e) {
                          layer.toast(errorText(e), 'alert');
                        }
                      }}
                    />
                  </View>
                  <Txt s={14}>{f.text}</Txt>
                </View>
              )) : (
                <View style={{ padding: 20 }}>
                  <Txt s={13} align="center" color={c.muted}>All follow-ups cleared.</Txt>
                </View>
              )}
            </Group>
          </Rise>
        ) : null}

        {showMemories ? (
          <Rise i={2}>
            <SecLabel label="Suggested contact memories" />
            <Group>
              {memories.length ? memories.map((m, idx) => (
                <View
                  key={m.id}
                  style={{
                    padding: 14, gap: 8,
                    borderBottomWidth: idx < memories.length - 1 ? 1 : 0, borderBottomColor: c.line,
                  }}
                >
                  <Press onPress={() => nav.go('contact', { contactId: m.contactId })} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Icon name="sparkle" size={14} color={c.aiText} />
                    <Txt s={14} w={700}>{m.contactName}</Txt>
                  </Press>
                  <Txt s={13} color={c.ink}>{m.fact}</Txt>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Btn
                      icon="check"
                      label="Save"
                      onPress={async () => {
                        try {
                          await patchContactMemory(m.contactId, m.id, { status: 'SAVED' });
                          invalidateContacts(qc, m.contactId);
                          layer.toast('Memory saved', 'check');
                        } catch (e) {
                          layer.toast(errorText(e), 'alert');
                        }
                      }}
                    />
                    <Btn
                      kind="soft"
                      label="Dismiss"
                      onPress={async () => {
                        try {
                          await patchContactMemory(m.contactId, m.id, { status: 'DISMISSED' });
                          invalidateContacts(qc, m.contactId);
                          layer.toast('Suggestion dismissed', 'x');
                        } catch (e) {
                          layer.toast(errorText(e), 'alert');
                        }
                      }}
                    />
                  </View>
                </View>
              )) : (
                <View style={{ padding: 20 }}>
                  <Txt s={13} align="center" color={c.muted}>No pending contact memory suggestions.</Txt>
                </View>
              )}
            </Group>
          </Rise>
        ) : null}
      </Pad>
    </ScreenScroll>
  );
}
