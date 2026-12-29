import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import {
  assistantNameOf, dayGroup, fmtTime, LANG,
  type Callback, type CallbackMode, type Contact, type LangId,
} from '@callmate/shared';
import { Sel } from '@/components/Choice';
import { Icon } from '@/components/Icon';
import { Press } from '@/components/Press';
import { Txt } from '@/components/Txt';
import { Avatar, Btn, Card, LockLine, Pill } from '@/components/ui';
import { CancelBtn, Grab, SheetSub, SheetTitle } from '@/layer/LayerProvider';
import { useLayer } from '@/layer/LayerContext';
import { measureOrigin, useNav } from '@/nav/NavContext';
import { isWeb, radius, useTheme } from '@/theme';
import { familyFor, webStack } from '@/theme/fonts';
import { errorText } from '@/lib/api/client';
import {
  cancelCallback, confirmCallback, createCallback, invalidateCallbacks, invalidateCallData,
  normalizeIndianPhone, previewCallback, rescheduleCallback, triggerCallbackNow, useContacts, useMe,
} from '@/lib/api/queries';
import { HoldButton } from '@/features/newcall/HoldButton';
import type { ViewRef } from '@/lib/refs';

function slotIsoFromNow(hours: number): string {
  return new Date(Date.now() + hours * 3_600_000).toISOString();
}

function slotIsoIst(hour24: number, min = 0, addDays = 0): string {
  const istOffset = 330 * 60_000;
  const now = new Date();
  const ist = new Date(now.getTime() + istOffset);
  const target = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + addDays, hour24, min, 0, 0) - istOffset;
  if (!addDays && target <= now.getTime() + 10 * 60_000) {
    return new Date(target + 24 * 3_600_000).toISOString();
  }
  return new Date(target).toISOString();
}

const TIME_SLOTS: { label: string; makeIso: () => string }[] = [
  { label: 'In 1 hr', makeIso: () => slotIsoFromNow(1) },
  { label: 'Today 5 PM', makeIso: () => slotIsoIst(17, 0, 0) },
  { label: 'Today 8 PM', makeIso: () => slotIsoIst(20, 0, 0) },
  { label: 'Tomorrow 10 AM', makeIso: () => slotIsoIst(10, 0, 1) },
  { label: 'Tomorrow 4 PM', makeIso: () => slotIsoIst(16, 0, 1) },
];

export function useCallbackActions() {
  const layer = useLayer();
  const nav = useNav();
  const qc = useQueryClient();
  const me = useMe();
  const asst = assistantNameOf(me.data?.settings);

  const openTriggerConfirm = useCallback((cb: Callback) => {
    layer.openSheet(close => (
      <TriggerCallbackSheet
        cb={cb}
        assistant={asst}
        close={close}
        onTriggered={(taskId, origin) => {
          invalidateCallbacks(qc);
          invalidateCallData(qc);
          close();
          nav.go('live', { taskId }, { t: 'reveal', origin });
        }}
      />
    ));
  }, [layer, asst, qc, nav]);

  const openReschedule = useCallback((cb: Callback) => {
    layer.openSheet(close => (
      <RescheduleCallbackSheet
        cb={cb}
        close={close}
        onSaved={() => {
          invalidateCallbacks(qc);
          close();
          layer.toast('Callback rescheduled', 'cal');
        }}
      />
    ));
  }, [layer, qc]);

  const openSchedule = useCallback((preset?: { contact?: Contact | null; targetName?: string; targetPhone?: string; reason?: string; sourceCallId?: string }) => {
    layer.openSheet(close => (
      <ScheduleCallbackSheet
        preset={preset}
        assistant={asst}
        close={close}
        onCreated={mode => {
          invalidateCallbacks(qc);
          close();
          layer.toast(mode === 'AUTO_PRECONFIRMED' ? 'Callback pre-confirmed & scheduled' : 'Callback reminder scheduled', 'cal');
        }}
      />
    ));
  }, [layer, asst, qc]);

  const quickConfirmRemind = useCallback(async (cb: Callback) => {
    try {
      await confirmCallback(cb.id, { mode: 'REMIND' });
      invalidateCallbacks(qc);
      layer.toast('Reminder scheduled · will prompt hold-to-call when due', 'cal');
    } catch (e) {
      layer.toast(errorText(e), 'alert');
    }
  }, [qc, layer]);

  const openPreconfirm = useCallback((cb: Callback) => {
    layer.openSheet(close => (
      <PreconfirmCallbackSheet
        cb={cb}
        assistant={asst}
        close={close}
        onConfirmed={() => {
          invalidateCallbacks(qc);
          close();
          layer.toast('Pre-confirmed · 1-tap cancel anytime before dial', 'check');
        }}
      />
    ));
  }, [layer, asst, qc]);

  const quickCancel = useCallback(async (cb: Callback) => {
    try {
      await cancelCallback(cb.id);
      invalidateCallbacks(qc);
      layer.toast('Callback cancelled', 'x');
    } catch (e) {
      layer.toast(errorText(e), 'alert');
    }
  }, [qc, layer]);

  return { openTriggerConfirm, openReschedule, openSchedule, quickConfirmRemind, openPreconfirm, quickCancel };
}

function TriggerCallbackSheet({ cb, assistant, close, onTriggered }: {
  cb: Callback;
  assistant: string;
  close: () => void;
  onTriggered: (taskId: string, origin: Awaited<ReturnType<typeof measureOrigin>>) => void;
}) {
  const { c } = useTheme();
  const layer = useLayer();
  const holdRef = useRef<ViewRef>(null);
  const [busy, setBusy] = useState(false);
  const first = cb.targetName.split(' ')[0];
  const isPreconfirmed = cb.mode === 'AUTO_PRECONFIRMED' && !!cb.confirmedAt;

  const firePreconfirmed = async () => {
    setBusy(true);
    try {
      const origin = await measureOrigin(holdRef);
      const res = await triggerCallbackNow(cb.id, { planHash: cb.planHash ?? undefined });
      onTriggered(res.task.id, origin);
    } catch (e) {
      layer.toast(errorText(e), 'alert');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View>
      <Grab />
      <SheetTitle>{isPreconfirmed ? 'Start pre-confirmed callback' : 'Confirm callback call'}</SheetTitle>
      <SheetSub>
        {isPreconfirmed
          ? 'You pre-confirmed this call with a hold earlier. Start it now or cancel anytime.'
          : 'Nothing is dialled until you hold the button.'}
      </SheetSub>

      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', marginTop: 16, padding: 12, borderRadius: radius.btnLg, backgroundColor: c.surface2 }}>
        <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: c.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="phone" size={18} color={c.brandText} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt s={16} w={700} numberOfLines={1}>{cb.targetName}</Txt>
          <Txt s={13} tabular color={c.muted}>{cb.targetPhoneDisplay}</Txt>
        </View>
        <Pill icon="translate" label={LANG[cb.language]?.name ?? cb.language} />
      </View>

      <View style={{ marginTop: 14, borderRadius: radius.btnLg, backgroundColor: c.aiSoft, padding: 14 }}>
        <LockLine label="Always said first · can’t be turned off" />
        <Txt s={14} lh={1.5}>{cb.opening.text}</Txt>
        {cb.opening.tr ? <Txt s={12} color={c.muted} style={{ marginTop: 6 }}>{cb.opening.tr}</Txt> : null}
      </View>

      <Txt s={12} w={600} ls={0.08} upper color={c.muted} style={{ marginTop: 16, marginBottom: 6 }}>
        {`${assistant} will cover`}
      </Txt>
      {(cb.plan.length ? cb.plan : [cb.reason]).map((item, idx) => (
        <View key={idx} style={{ flexDirection: 'row', gap: 10, paddingVertical: 5, alignItems: 'flex-start' }}>
          <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }}>
            <Txt f="mono" s={12} color={c.muted}>{String(idx + 1)}</Txt>
          </View>
          <Txt s={14} style={{ flex: 1 }}>{item}</Txt>
        </View>
      ))}

      {isPreconfirmed ? (
        <View ref={holdRef} collapsable={false} style={{ marginTop: 20 }}>
          <Btn lg icon="phone" label={busy ? 'Dialling…' : `Call ${first} now`} disabled={busy} onPress={() => { void firePreconfirmed(); }} />
        </View>
      ) : (
        <HoldButton
          ref={holdRef}
          label={`Hold to call ${first}`}
          onConfirm={async holdMs => {
            try {
              const origin = await measureOrigin(holdRef);
              const res = await triggerCallbackNow(cb.id, { planHash: cb.planHash ?? '', holdMs });
              onTriggered(res.task.id, origin);
            } catch (e) {
              layer.toast(errorText(e), 'alert');
            }
          }}
        />
      )}
      <CancelBtn onPress={close} />
    </View>
  );
}

function PreconfirmCallbackSheet({ cb, assistant, close, onConfirmed }: {
  cb: Callback; assistant: string; close: () => void; onConfirmed: () => void;
}) {
  const { c } = useTheme();
  const layer = useLayer();
  return (
    <View>
      <Grab />
      <SheetTitle>Pre-confirm auto-callback</SheetTitle>
      <SheetSub>{`Scheduled for ${dayGroup(cb.scheduledFor)}, ${fmtTime(cb.scheduledFor)}. You can cancel or reschedule anytime before dial.`}</SheetSub>
      <View style={{ marginTop: 14, borderRadius: radius.btnLg, backgroundColor: c.aiSoft, padding: 14 }}>
        <LockLine label="Locked AI opening" />
        <Txt s={14} lh={1.5}>{cb.opening.text}</Txt>
      </View>
      <Txt s={13} color={c.muted} style={{ marginTop: 12 }}>
        {`${assistant} will follow: ${cb.reason}`}
      </Txt>
      <HoldButton
        label="Hold to pre-confirm"
        onConfirm={async holdMs => {
          try {
            await confirmCallback(cb.id, { mode: 'AUTO_PRECONFIRMED', planHash: cb.planHash ?? '', holdMs });
            onConfirmed();
          } catch (e) {
            layer.toast(errorText(e), 'alert');
          }
        }}
      />
      <CancelBtn onPress={close} />
    </View>
  );
}

function RescheduleCallbackSheet({ cb, close, onSaved }: { cb: Callback; close: () => void; onSaved: () => void }) {
  const { c } = useTheme();
  const layer = useLayer();
  const [slotIdx, setSlotIdx] = useState(1);
  const [reason, setReason] = useState(cb.reason);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      await rescheduleCallback(cb.id, {
        scheduledFor: TIME_SLOTS[slotIdx].makeIso(),
        reason: reason.trim() !== cb.reason ? reason.trim() : undefined,
      });
      onSaved();
    } catch (e) {
      layer.toast(errorText(e), 'alert');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View>
      <Grab />
      <SheetTitle>Reschedule callback</SheetTitle>
      <SheetSub>{`${cb.targetName} · ${cb.targetPhoneDisplay}`}</SheetSub>

      <Txt s={12} w={600} ls={0.08} upper color={c.muted} style={{ marginTop: 18, marginBottom: 8 }}>New time</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {TIME_SLOTS.map((s, idx) => (
          <Sel key={s.label} label={s.label} on={slotIdx === idx} onPress={() => setSlotIdx(idx)} />
        ))}
      </View>

      <Txt s={12} w={600} ls={0.08} upper color={c.muted} style={{ marginTop: 16, marginBottom: 6 }}>Callback note</Txt>
      <TextInput
        value={reason}
        onChangeText={setReason}
        multiline
        maxLength={600}
        style={{
          minHeight: 72, borderRadius: radius.field, borderWidth: 1.5, borderColor: c.line,
          backgroundColor: c.surface, padding: 12, color: c.ink, fontSize: 14,
          fontFamily: isWeb ? webStack('body', 400) : familyFor('body', 400), outlineStyle: 'none',
        } as object}
      />
      {cb.mode === 'AUTO_PRECONFIRMED' && reason.trim() !== cb.reason ? (
        <Txt s={12} color={c.aiText} style={{ marginTop: 6 }}>
          Editing the call goal resets pre-confirmation to Remind mode for safety.
        </Txt>
      ) : null}

      <View style={{ marginTop: 18 }}>
        <Btn lg label={busy ? 'Saving…' : 'Save new time'} disabled={busy || reason.trim().length < 4} onPress={() => { void save(); }} />
      </View>
      <CancelBtn onPress={close} />
    </View>
  );
}

function ScheduleCallbackSheet({ preset, assistant, close, onCreated }: {
  preset?: { contact?: Contact | null; targetName?: string; targetPhone?: string; reason?: string; sourceCallId?: string };
  assistant: string;
  close: () => void;
  onCreated: (mode: CallbackMode) => void;
}) {
  const { c } = useTheme();
  const layer = useLayer();
  const contacts = useContacts('');
  const [selectedContact, setSelectedContact] = useState<Contact | null>(preset?.contact ?? null);
  const [targetName, setTargetName] = useState(preset?.contact?.name ?? preset?.targetName ?? '');
  const [targetPhone, setTargetPhone] = useState(preset?.contact?.phone ?? preset?.targetPhone ?? '');
  const [reason, setReason] = useState(preset?.reason ?? '');
  const [slotIdx, setSlotIdx] = useState(1);
  const [mode, setMode] = useState<CallbackMode>('REMIND');
  const [lang, setLang] = useState<LangId | 'auto'>('auto');
  const [preview, setPreview] = useState<{ plan: string[]; opening: { text: string; tr?: string }; planHash: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const pickContact = (ct: Contact) => {
    setSelectedContact(ct);
    setTargetName(ct.name);
    setTargetPhone(ct.phone);
  };

  // Search saved contacts by name / number while typing in the name field.
  const query = selectedContact ? '' : targetName.trim();
  const search = useContacts(query);
  const matches = query.length > 0 ? (search.data?.items ?? []).slice(0, 5) : [];

  const normalizedTargetPhone = normalizeIndianPhone(targetPhone);

  useEffect(() => {
    if (mode !== 'AUTO_PRECONFIRMED') { setPreview(null); return; }
    if (!targetName.trim() || !/^\+91\d{10}$/.test(normalizedTargetPhone) || reason.trim().length < 4) {
      setPreview(null);
      return;
    }
    const timer = setTimeout(() => {
      previewCallback({
        contactId: selectedContact?.id,
        targetName: targetName.trim(),
        targetPhone: normalizedTargetPhone,
        reason: reason.trim(),
        language: lang,
      }).then(res => setPreview(res)).catch(() => setPreview(null));
    }, 350);
    return () => clearTimeout(timer);
  }, [mode, selectedContact?.id, targetName, normalizedTargetPhone, reason, lang]);

  const validInput = targetName.trim().length > 0 && /^\+91\d{10}$/.test(normalizedTargetPhone) && reason.trim().length >= 4;

  const submitRemind = async () => {
    setBusy(true);
    try {
      await createCallback({
        contactId: selectedContact?.id,
        sourceCallId: preset?.sourceCallId,
        targetName: targetName.trim(),
        targetPhone: normalizedTargetPhone,
        reason: reason.trim(),
        scheduledFor: TIME_SLOTS[slotIdx].makeIso(),
        mode: 'REMIND',
        language: lang,
        retryPolicy: { maxRetries: 2, intervalMinutes: 15 },
      });
      onCreated('REMIND');
    } catch (e) {
      layer.toast(errorText(e), 'alert');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={{ maxHeight: 560 }} showsVerticalScrollIndicator={false}>
      <Grab />
      <SheetTitle>Schedule smart callback</SheetTitle>
      <SheetSub>{`Choose when ${assistant} should remind you or prep the call.`}</SheetSub>

      {!preset?.targetPhone && (contacts.data?.items.length ?? 0) > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 14 }} contentContainerStyle={{ gap: 10 }}>
          {contacts.data!.items.slice(0, 8).map(ct => (
            <Press key={ct.id} onPress={() => pickContact(ct)} style={{ alignItems: 'center', gap: 4, width: 64 }}>
              <View style={{ padding: 2, borderRadius: 24, borderWidth: 2, borderColor: selectedContact?.id === ct.id ? c.brand : 'transparent' }}>
                <Avatar hue={ct.hue} initials={ct.initials} size={40} fontSize={13} />
              </View>
              <Txt s={11} numberOfLines={1} w={selectedContact?.id === ct.id ? 700 : 500}>{ct.name.split(' ')[0]}</Txt>
            </Press>
          ))}
        </ScrollView>
      ) : null}

      <View style={{ gap: 10, marginTop: 14 }}>
        <TextInput
          testID="callback-name-input"
          value={targetName}
          onChangeText={t => { setSelectedContact(null); setTargetName(t); }}
          placeholder="Search contacts or type a name"
          placeholderTextColor={c.muted}
          autoCorrect={false}
          style={{
            height: 44, borderRadius: radius.btn, borderWidth: 1.5, borderColor: selectedContact ? c.brand : c.line, backgroundColor: c.surface,
            paddingHorizontal: 12, color: c.ink, fontSize: 14, fontFamily: isWeb ? webStack('body', 400) : familyFor('body', 400),
          } as object}
        />
        {query.length > 0 ? (
          <View style={{ marginTop: -4, borderRadius: radius.btn, borderWidth: 1, borderColor: c.line, backgroundColor: c.surface, overflow: 'hidden' }}>
            {matches.length ? matches.map((ct, idx) => (
              <Press
                key={ct.id}
                testID={`callback-search-${ct.id}`}
                onPress={() => pickContact(ct)}
                style={{
                  flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 10,
                  borderBottomWidth: idx < matches.length - 1 ? 1 : 0, borderBottomColor: c.line,
                }}
              >
                <Avatar hue={ct.hue} initials={ct.initials} size={32} fontSize={12} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Txt s={14} w={600} numberOfLines={1}>{ct.name}</Txt>
                  <Txt s={12} tabular color={c.muted} numberOfLines={1}>{ct.phoneDisplay}</Txt>
                </View>
                {ct.vipBypass ? <Icon name="star" size={13} color={c.aiText} /> : null}
              </Press>
            )) : (
              <View style={{ paddingVertical: 10, paddingHorizontal: 12 }}>
                <Txt s={12} color={c.muted}>
                  {search.isFetching ? 'Searching contacts…' : `No saved contact matches “${query}”. Enter the number below to call them as a new contact.`}
                </Txt>
              </View>
            )}
          </View>
        ) : null}
        <TextInput
          value={targetPhone}
          onChangeText={t => { setSelectedContact(null); setTargetPhone(t); }}
          placeholder="+919840011223"
          placeholderTextColor={c.muted}
          keyboardType="phone-pad"
          style={{
            height: 44, borderRadius: radius.btn, borderWidth: 1.5, borderColor: c.line, backgroundColor: c.surface,
            paddingHorizontal: 12, color: c.ink, fontSize: 14, fontFamily: isWeb ? webStack('mono', 500) : familyFor('mono', 500),
          } as object}
        />
        <TextInput
          value={reason}
          onChangeText={setReason}
          placeholder={`What should ${assistant} ask or follow up on?`}
          placeholderTextColor={c.muted}
          multiline
          style={{
            minHeight: 72, borderRadius: radius.btn, borderWidth: 1.5, borderColor: c.line, backgroundColor: c.surface,
            padding: 12, color: c.ink, fontSize: 14, fontFamily: isWeb ? webStack('body', 400) : familyFor('body', 400),
          } as object}
        />
      </View>

      <Txt s={12} w={600} ls={0.08} upper color={c.muted} style={{ marginTop: 14, marginBottom: 8 }}>When</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {TIME_SLOTS.map((s, idx) => (
          <Sel key={s.label} label={s.label} on={slotIdx === idx} onPress={() => setSlotIdx(idx)} />
        ))}
      </View>

      <Txt s={12} w={600} ls={0.08} upper color={c.muted} style={{ marginTop: 14, marginBottom: 8 }}>Confirmation mode</Txt>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Sel label="Remind & hold later" on={mode === 'REMIND'} onPress={() => setMode('REMIND')} />
        <Sel label="Pre-confirm auto-dial" on={mode === 'AUTO_PRECONFIRMED'} onPress={() => setMode('AUTO_PRECONFIRMED')} />
      </View>
      <Txt s={12} color={c.muted} style={{ marginTop: 6 }}>
        {mode === 'REMIND'
          ? 'Callmate notifies you when due and waits for your hold-to-confirm.'
          : 'Requires holding the button right now. 1-tap cancel/reschedule stays available until dial.'}
      </Txt>

      {mode === 'AUTO_PRECONFIRMED' ? (
        <View style={{ marginTop: 12 }}>
          {preview ? (
            <View style={{ borderRadius: radius.btnLg, backgroundColor: c.aiSoft, padding: 12 }}>
              <LockLine label="Locked AI opening" />
              <Txt s={13} lh={1.45}>{preview.opening.text}</Txt>
            </View>
          ) : null}
          <HoldButton
            label="Hold to pre-confirm callback"
            disabled={!preview || busy}
            onConfirm={async holdMs => {
              if (!preview) return;
              setBusy(true);
              try {
                await createCallback({
                  contactId: selectedContact?.id,
                  sourceCallId: preset?.sourceCallId,
                  targetName: targetName.trim(),
                  targetPhone: normalizedTargetPhone,
                  reason: reason.trim(),
                  scheduledFor: TIME_SLOTS[slotIdx].makeIso(),
                  mode: 'AUTO_PRECONFIRMED',
                  language: lang,
                  planHash: preview.planHash,
                  holdMs,
                  retryPolicy: { maxRetries: 2, intervalMinutes: 15 },
                });
                onCreated('AUTO_PRECONFIRMED');
              } catch (e) {
                layer.toast(errorText(e), 'alert');
              } finally {
                setBusy(false);
              }
            }}
          />
        </View>
      ) : (
        <View style={{ marginTop: 16 }}>
          <Btn lg label={busy ? 'Scheduling…' : 'Schedule reminder'} disabled={!validInput || busy} onPress={() => { void submitRemind(); }} />
        </View>
      )}
      <CancelBtn onPress={close} />
    </ScrollView>
  );
}

export function CallbackCardRow({ cb, onTrigger, onConfirmRemind, onPreconfirm, onReschedule, onCancel, last }: {
  cb: Callback;
  onTrigger: (cb: Callback) => void;
  onConfirmRemind: (cb: Callback) => void;
  onPreconfirm: (cb: Callback) => void;
  onReschedule: (cb: Callback) => void;
  onCancel: (cb: Callback) => void;
  last?: boolean;
}) {
  const { c } = useTheme();
  const isSuggested = cb.status === 'SUGGESTED';
  const isScheduled = cb.status === 'SCHEDULED';
  const isMissed = cb.status === 'MISSED';
  const isPreconfirmed = cb.mode === 'AUTO_PRECONFIRMED' && !!cb.confirmedAt;

  const badgeBg = isSuggested ? c.aiSoft : isPreconfirmed ? c.themSoft : isMissed ? c.dangerSoft : c.brandSoft;
  const badgeFg = isSuggested ? c.aiText : isPreconfirmed ? c.themText : isMissed ? c.danger : c.brandText;
  const badgeIcon = isSuggested ? 'sparkle' : isPreconfirmed ? 'lock' : isMissed ? 'alert' : 'clock';
  const badgeText = isSuggested
    ? 'Suggested from call'
    : isPreconfirmed
      ? 'Pre-confirmed'
      : isMissed
        ? 'Missed · retry'
        : cb.status === 'COMPLETED'
          ? 'Completed'
          : cb.status === 'CANCELLED'
            ? 'Cancelled'
            : 'Remind';

  return (
    <View style={{ padding: 14, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.line, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: badgeBg, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={badgeIcon} size={17} color={badgeFg} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt s={15} w={700} numberOfLines={1}>{cb.targetName}</Txt>
          <Txt s={12} color={c.muted} tabular numberOfLines={1}>{`${dayGroup(cb.scheduledFor)}, ${fmtTime(cb.scheduledFor)} · ${cb.targetPhoneDisplay}`}</Txt>
        </View>
        <View style={{ paddingHorizontal: 9, height: 24, borderRadius: 999, backgroundColor: badgeBg, justifyContent: 'center' }}>
          <Txt s={11} w={700} color={badgeFg}>{badgeText}</Txt>
        </View>
      </View>
      <Txt s={13} lh={1.4} color={c.ink}>{cb.reason}</Txt>
      {(isSuggested || isScheduled || isMissed) ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 }}>
          {isSuggested ? (
            <>
              <Btn sm icon="cal" label="Remind me" style={{ flex: 1, paddingHorizontal: 10 }} onPress={() => onConfirmRemind(cb)} />
              <Btn sm kind="soft" icon="lock" label="Pre-confirm" style={{ flex: 1, paddingHorizontal: 10 }} onPress={() => onPreconfirm(cb)} />
              <Btn sm kind="soft" label="Dismiss" style={{ paddingHorizontal: 11 }} onPress={() => onCancel(cb)} />
            </>
          ) : (
            <>
              <Btn sm icon="phone" label={isPreconfirmed ? 'Call now' : 'Hold to call'} style={{ flex: 1, paddingHorizontal: 10 }} onPress={() => onTrigger(cb)} />
              <Btn sm kind="soft" icon="clock" label="Reschedule" style={{ flex: 1, paddingHorizontal: 10 }} onPress={() => onReschedule(cb)} />
              <Btn sm kind="soft" label="Cancel" style={{ paddingHorizontal: 11 }} onPress={() => onCancel(cb)} />
            </>
          )}
        </View>
      ) : null}
    </View>
  );
}
