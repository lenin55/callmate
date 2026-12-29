import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import {
  assistantNameOf, CONTACT_CATEGORIES, CONTACT_CATEGORY_INFO, CONTACT_TONES, CONTACT_TONE_INFO,
  dayGroup, fmtTime, LANG,
  type ContactCategory, type ContactMemory, type ContactTone,
} from '@callmate/shared';
import { Sel } from '@/components/Choice';
import { Icon } from '@/components/Icon';
import { Press } from '@/components/Press';
import { Rise } from '@/components/Rise';
import { Txt } from '@/components/Txt';
import { Avatar, Btn, Card, Dots, Group, Pill, SecLabel } from '@/components/ui';
import { Pad, ScreenScroll, SubHead } from '@/components/layout';
import { CancelBtn, Grab, SheetSub, SheetTitle } from '@/layer/LayerProvider';
import { useLayer } from '@/layer/LayerContext';
import { useNav } from '@/nav/NavContext';
import type { ScreenParams } from '@/nav/types';
import { isWeb, radius, useTheme } from '@/theme';
import { familyFor, webStack } from '@/theme/fonts';
import { errorText } from '@/lib/api/client';
import {
  createContactMemory, deleteContactMemory, invalidateCallData, invalidateContacts,
  patchContact, patchContactMemory, patchFollowUp, useContactTimeline, useMe,
} from '@/lib/api/queries';
import { CallbackCardRow, useCallbackActions } from '@/features/callbacks/CallbackSheets';
import { SwitchRow } from '@/features/you/rows';

export function ContactDetailScreen({ params }: { params: ScreenParams }) {
  const { c } = useTheme();
  const nav = useNav();
  const layer = useLayer();
  const qc = useQueryClient();
  const me = useMe();
  const asst = assistantNameOf(me.data?.settings);
  const contactId = params.contactId ?? params.id ?? '';
  const tl = useContactTimeline(contactId);
  const cbActions = useCallbackActions();
  const [newFact, setNewFact] = useState('');
  const [savingFact, setSavingFact] = useState(false);

  if (!tl.data) {
    return (
      <ScreenScroll>
        <SubHead title={tl.isError ? 'Contact not found' : 'Contact'} />
        <Pad>
          {tl.isError ? (
            <Card r={22} style={{ marginTop: 12, padding: 24, alignItems: 'center', gap: 8 }}>
              <Icon name="alert" size={24} color={c.danger} />
              <Txt s={14} color={c.muted}>{errorText(tl.error)}</Txt>
            </Card>
          ) : (
            <Card r={22} style={{ marginTop: 12, padding: 28, alignItems: 'center', gap: 12 }}>
              <Dots color={c.brand} />
              <Txt s={14} color={c.muted}>Loading relationship timeline…</Txt>
            </Card>
          )}
        </Pad>
      </ScreenScroll>
    );
  }

  const { contact, memories, calls, openFollowUps, callbacks } = tl.data;
  const savedMems = memories.filter(m => m.status === 'SAVED');
  const pendingMems = memories.filter(m => m.status === 'SUGGESTED');

  const updateMeta = async (patch: { category?: ContactCategory; tone?: ContactTone; vipBypass?: boolean }) => {
    try {
      await patchContact(contact.id, patch);
      invalidateContacts(qc, contact.id);
      layer.toast('Contact updated', 'check');
    } catch (e) {
      layer.toast(errorText(e), 'alert');
    }
  };

  const addMemory = async () => {
    const fact = newFact.trim();
    if (fact.length < 2) return;
    setSavingFact(true);
    try {
      await createContactMemory(contact.id, fact);
      setNewFact('');
      invalidateContacts(qc, contact.id);
      layer.toast('Memory saved', 'sparkle');
    } catch (e) {
      layer.toast(errorText(e), 'alert');
    } finally {
      setSavingFact(false);
    }
  };

  const openEditMemory = (m: ContactMemory) => {
    layer.openSheet(close => (
      <EditMemorySheet
        memory={m}
        onSave={async nextFact => {
          await patchContactMemory(contact.id, m.id, { fact: nextFact, status: 'SAVED' });
          invalidateContacts(qc, contact.id);
          close();
          layer.toast('Memory updated', 'check');
        }}
        onDelete={async () => {
          await deleteContactMemory(contact.id, m.id);
          invalidateContacts(qc, contact.id);
          close();
          layer.toast('Memory deleted', 'trash');
        }}
        close={close}
      />
    ));
  };

  const handleSuggestion = async (m: ContactMemory, status: 'SAVED' | 'DISMISSED') => {
    try {
      await patchContactMemory(contact.id, m.id, { status });
      invalidateContacts(qc, contact.id);
      layer.toast(status === 'SAVED' ? 'Memory saved to contact' : 'Suggestion dismissed', status === 'SAVED' ? 'check' : 'x');
    } catch (e) {
      layer.toast(errorText(e), 'alert');
    }
  };

  return (
    <ScreenScroll>
      <SubHead title={contact.name} />
      <Pad>
        <Rise>
          <Card r={24} style={{ marginTop: 10, padding: 18, gap: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <Avatar hue={contact.hue} initials={contact.initials} size={56} fontSize={20} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <Txt f="display" w={700} s={19} numberOfLines={1}>{contact.name}</Txt>
                  {contact.vipBypass ? <Pill icon="star" label="VIP ring-through" /> : null}
                </View>
                <Txt f="mono" s={13} color={c.muted} style={{ marginTop: 2 }}>{contact.phoneDisplay}</Txt>
                <Txt s={13} color={c.muted} style={{ marginTop: 2 }}>
                  {`${CONTACT_CATEGORY_INFO[contact.category].label} · ${LANG[contact.language]?.name ?? contact.language}${contact.tag ? ` · ${contact.tag}` : ''}`}
                </Txt>
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Btn icon="phone" label={`Call via ${asst}`} style={{ flex: 1 }} onPress={() => nav.go('newcall', { contactId: contact.id }, { t: 'up' })} />
              <Btn kind="soft" icon="cal" label="Callback" style={{ flex: 1 }} onPress={() => cbActions.openSchedule({ contact })} />
            </View>
          </Card>
        </Rise>

        <SecLabel label="Relationship & screening" />
        <Rise i={1}>
          <Card r={22} style={{ padding: 16, gap: 12 }}>
            <View>
              <Txt s={12} w={600} ls={0.08} upper color={c.muted} style={{ marginBottom: 8 }}>Category</Txt>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {CONTACT_CATEGORIES.map(cat => (
                  <Sel key={cat} label={CONTACT_CATEGORY_INFO[cat].label} on={contact.category === cat} onPress={() => { void updateMeta({ category: cat }); }} />
                ))}
              </View>
            </View>
            <View>
              <Txt s={12} w={600} ls={0.08} upper color={c.muted} style={{ marginBottom: 8 }}>Conversation tone</Txt>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {CONTACT_TONES.map(t => (
                  <Sel key={t} label={CONTACT_TONE_INFO[t].label} on={contact.tone === t} onPress={() => { void updateMeta({ tone: t }); }} />
                ))}
              </View>
            </View>
          </Card>
          <Group style={{ marginTop: 10 }}>
            <SwitchRow
              icon="star"
              title="VIP ring-through"
              sub="Always ring you even during quiet hours or busy status modes"
              value={contact.vipBypass}
              onChange={v => { void updateMeta({ vipBypass: v }); }}
              last
            />
          </Group>
        </Rise>

        {pendingMems.length ? (
          <>
            <SecLabel label="AI-suggested memories" />
            <Rise i={2}>
              <View style={{ gap: 8 }}>
                {pendingMems.map(m => (
                  <Card key={m.id} r={18} style={{ padding: 14, backgroundColor: c.aiSoft, gap: 10 }}>
                    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
                      <Icon name="sparkle" size={16} color={c.aiText} />
                      <Txt s={14} w={500} style={{ flex: 1 }}>{m.fact}</Txt>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <Btn icon="check" label="Save memory" onPress={() => { void handleSuggestion(m, 'SAVED'); }} />
                      <Btn kind="soft" label="Dismiss" onPress={() => { void handleSuggestion(m, 'DISMISSED'); }} />
                    </View>
                  </Card>
                ))}
              </View>
            </Rise>
          </>
        ) : null}

        <SecLabel label="Saved contact memory" />
        <Rise i={3}>
          <Card r={22} style={{ padding: 14, gap: 10 }}>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <TextInput
                value={newFact}
                onChangeText={setNewFact}
                placeholder="Add preference, rate, address, or reminder…"
                placeholderTextColor={c.muted}
                maxLength={280}
                style={{
                  flex: 1, height: 42, borderRadius: radius.btn, backgroundColor: c.surface2, paddingHorizontal: 12,
                  color: c.ink, fontSize: 14, fontFamily: isWeb ? webStack('body', 400) : familyFor('body', 400),
                } as object}
              />
              <Btn icon="plus" label={savingFact ? 'Saving…' : 'Add'} disabled={savingFact || newFact.trim().length < 2} onPress={() => { void addMemory(); }} />
            </View>
            {savedMems.length ? savedMems.map((m, idx) => (
              <Press key={m.id} onPress={() => openEditMemory(m)} activeBg={c.surface2} style={{
                flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 6,
                borderTopWidth: idx === 0 ? 1 : 0, borderBottomWidth: 1, borderColor: c.line,
              }}>
                <Icon name="book" size={16} color={c.brandText} />
                <View style={{ flex: 1 }}>
                  <Txt s={14} lh={1.4}>{m.fact}</Txt>
                  <Txt s={11} color={c.muted}>{m.source === 'AI_SUGGESTED' ? 'From call · tap to edit or delete' : 'Added by you · tap to edit'}</Txt>
                </View>
                <Icon name="edit" size={16} color={c.muted} />
              </Press>
            )) : (
              <Txt s={13} color={c.muted} style={{ paddingVertical: 8 }}>
                No saved memories yet. Add notes so Callmate remembers context across calls.
              </Txt>
            )}
          </Card>
        </Rise>

        {callbacks.length ? (
          <>
            <SecLabel label="Callbacks" />
            <Group>
              {callbacks.map((cb, idx) => (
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
              ))}
            </Group>
          </>
        ) : null}

        {openFollowUps.length ? (
          <>
            <SecLabel label="Open follow-ups" />
            <Group>
              {openFollowUps.map((f, idx) => (
                <Press
                  key={f.id}
                  onPress={async () => {
                    try {
                      await patchFollowUp(f.callId, f.id, true);
                      invalidateContacts(qc, contact.id);
                      invalidateCallData(qc);
                      layer.toast(`Done: ${f.text}`, 'check');
                    } catch (e) {
                      layer.toast(errorText(e), 'alert');
                    }
                  }}
                  style={{
                    flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14,
                    borderBottomWidth: idx < openFollowUps.length - 1 ? 1 : 0, borderBottomColor: c.line,
                  }}
                >
                  <Icon name="plus" size={16} color={c.brandText} />
                  <View style={{ flex: 1 }}>
                    <Txt s={14} w={500}>{f.text}</Txt>
                    <Txt s={12} color={c.muted}>{`${dayGroup(f.startedAt)}, ${fmtTime(f.startedAt)} · Tap to complete`}</Txt>
                  </View>
                </Press>
              ))}
            </Group>
          </>
        ) : null}

        <SecLabel label="Call history" />
        <Group>
          {calls.length ? calls.map((call, idx) => (
            <Press
              key={call.id}
              onPress={() => nav.go('detail', { id: call.id })}
              activeBg={c.surface2}
              style={{
                padding: 14, gap: 4,
                borderBottomWidth: idx < calls.length - 1 ? 1 : 0, borderBottomColor: c.line,
              }}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Txt s={14} w={700}>{call.kind === 'out' ? `By ${asst}` : call.kind === 'in' ? 'Screened' : 'Blocked'}</Txt>
                <Txt s={12} color={c.muted}>{`${dayGroup(call.startedAt)}, ${fmtTime(call.startedAt)}`}</Txt>
              </View>
              <Txt s={13} color={c.muted} numberOfLines={2}>{call.summary}</Txt>
            </Press>
          )) : (
            <View style={{ padding: 20 }}>
              <Txt s={13} align="center" color={c.muted}>No calls with this contact yet.</Txt>
            </View>
          )}
        </Group>
      </Pad>
    </ScreenScroll>
  );
}

function EditMemorySheet({ memory, onSave, onDelete, close }: {
  memory: ContactMemory;
  onSave: (fact: string) => Promise<void>;
  onDelete: () => Promise<void>;
  close: () => void;
}) {
  const { c } = useTheme();
  const [fact, setFact] = useState(memory.fact);
  const [busy, setBusy] = useState(false);

  return (
    <View>
      <Grab />
      <SheetTitle>Edit contact memory</SheetTitle>
      <SheetSub>You have full control over what Callmate remembers.</SheetSub>
      <TextInput
        value={fact}
        onChangeText={setFact}
        multiline
        maxLength={280}
        style={{
          marginTop: 14, minHeight: 84, borderRadius: radius.field, borderWidth: 1.5, borderColor: c.line,
          backgroundColor: c.surface, padding: 12, color: c.ink, fontSize: 15,
          fontFamily: isWeb ? webStack('body', 400) : familyFor('body', 400),
        } as object}
      />
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
        <Btn
          kind="danger"
          icon="trash"
          label="Delete"
          disabled={busy}
          style={{ flex: 1 }}
          onPress={() => { setBusy(true); void onDelete().finally(() => setBusy(false)); }}
        />
        <Btn
          icon="check"
          label={busy ? 'Saving…' : 'Save'}
          disabled={busy || fact.trim().length < 2}
          style={{ flex: 1 }}
          onPress={() => { setBusy(true); void onSave(fact.trim()).finally(() => setBusy(false)); }}
        />
      </View>
      <CancelBtn onPress={close} />
    </View>
  );
}
