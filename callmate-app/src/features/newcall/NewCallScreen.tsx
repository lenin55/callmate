import { useEffect, useState } from 'react';
import { TextInput, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { assistantNameOf, CONTACT_CATEGORY_INFO, formatPhone, hueOf, initialsOf, LANG, type Contact, type LangId } from '@callmate/shared';
import { Sel, Bump } from '@/components/Choice';
import { Icon } from '@/components/Icon';
import { Press } from '@/components/Press';
import { Rise } from '@/components/Rise';
import { Txt } from '@/components/Txt';
import { Avatar, Btn, Group } from '@/components/ui';
import { FieldLabel, Pad, TabScreen } from '@/components/layout';
import { useLayer } from '@/layer/LayerContext';
import { useNav } from '@/nav/NavContext';
import type { ScreenParams } from '@/nav/types';
import { isWeb, useTheme } from '@/theme';
import { familyFor, webStack } from '@/theme/fonts';
import { errorText } from '@/lib/api/client';
import { createContact, createTask, invalidateContacts, useContacts, useMe } from '@/lib/api/queries';
import type { DeviceContact } from '@/lib/deviceContacts';
import { useMicPermission } from '@/lib/micPermission';
import { useVoiceDictation } from '@/lib/voice';
import { PRESETS, presetGoal } from '@/features/home/presets';
import { SwitchRow } from '@/features/you/rows';
import { useConfirmCall } from './ConfirmSheet';
import { PlanCard } from './PlanCard';
import { usePlanPreview } from './usePlanPreview';
import { WhoPicker } from './WhoPicker';

export function NewCallScreen({ params }: { params: ScreenParams }) {
  const { c, shadow } = useTheme();
  const nav = useNav();
  const layer = useLayer();
  const qc = useQueryClient();
  const me = useMe();
  const s = me.data?.settings;
  const user = me.data?.user.displayName ?? '';
  const asst = assistantNameOf(s);
  const confirmCall = useConfirmCall();
  const all = useContacts('');
  const [contactId, setContactId] = useState<string | null>(params.contactId ?? null);
  const [goal, setGoal] = useState(params.goal ?? '');
  const [lang, setLang] = useState<LangId | 'auto'>('auto');
  const [picking, setPicking] = useState(!params.contactId);
  const [listen, setListen] = useState(s?.listenLive ?? true);
  const [handover, setHandover] = useState(s?.handover ?? true);
  const [focus, setFocus] = useState(false);
  const [busy, setBusy] = useState(false);
  const [bump, setBump] = useState(0);
  const contact = all.data?.items.find(x => x.id === contactId) ?? null;
  /** Someone picked from the phone, or a number typed in. Saved to Callmate only when the call is reviewed. */
  const [devicePick, setDevicePick] = useState<DeviceContact | null>(null);
  const isTyped = devicePick?.name === formatPhone(devicePick?.phone ?? '');
  const { plan, thinking } = usePlanPreview(goal, contactId);
  const micPerm = useMicPermission();
  const mic = useVoiceDictation({
    onTranscript: text => setGoal(prev => (prev.trim() ? `${prev.trim()} ${text}` : text).slice(0, 600)),
    onError: msg => layer.toast(msg, 'mic'),
    confirmPermission: micPerm.confirmPermission,
    onPermissionDenied: micPerm.onPermissionDenied,
  });

  const presetFor = (ct: Contact) => PRESETS.find(p => p.contact === ct.name);
  const isPresetGoal = (g: string) => PRESETS.some(p => presetGoal(p.goal, user) === g.trim());

  // Prefill a preset goal for "Call via" from a summary.
  useEffect(() => {
    if (contact && !goal && !params.goal) { const p = presetFor(contact); if (p) setGoal(presetGoal(p.goal, user)); }
    // Only when the contact first resolves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contact?.id]);

  const pick = (ct: Contact) => {
    setContactId(ct.id);
    setDevicePick(null);
    setPicking(false);
    const p = presetFor(ct);
    if (p && (!goal.trim() || isPresetGoal(goal))) setGoal(presetGoal(p.goal, user));
    setBump(b => b + 1);
  };

  const pickDevice = (ct: DeviceContact) => {
    setDevicePick(ct);
    setContactId(null);
    setPicking(false);
    setBump(b => b + 1);
  };

  const review = async () => {
    if (!contactId && !devicePick) return;
    setBusy(true);
    try {
      let id = contactId;
      if (!id && devicePick) {
        id = (await createContact({ name: devicePick.name, phone: devicePick.phone, category: 'PERSONAL' })).id;
        // Going back and reviewing again must not save the same person twice.
        setContactId(id);
        invalidateContacts(qc);
      }
      if (!id) return;
      confirmCall(await createTask({ contactId: id, goal: goal.trim(), language: lang, listenLive: listen, handover }));
    } catch (e) { layer.toast(errorText(e), 'alert'); } finally { setBusy(false); }
  };

  const langs: [LangId | 'auto', string][] = [
    ['auto', contact ? `Auto · ${LANG[contact.language].native}` : 'Auto'],
    ...Array.from(new Set<LangId>(['en', 'ta', 'hi', ...(s?.languages ?? [])])).map(l => [l, LANG[l].native] as [LangId, string]),
  ];

  return (
    <TabScreen title="New call">
      <Pad>
        {params.playbookTitle ? (
          <Rise style={{ flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, paddingHorizontal: 14, borderRadius: 14, backgroundColor: c.aiSoft, marginTop: 8 }}>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flex: 1 }}>
              <Icon name="sparkle" size={16} color={c.aiText} />
              <Txt s={13} w={600} color={c.aiText} style={{ flex: 1 }} numberOfLines={1}>
                {`Playbook: ${params.playbookTitle}${params.suggestedCategory ? ` · Best for ${CONTACT_CATEGORY_INFO[params.suggestedCategory].label}` : ''}`}
              </Txt>
            </View>
          </Rise>
        ) : null}
        {params.dictated ? (
          <Rise style={{ flexDirection: 'row', gap: 8, alignItems: 'center', paddingVertical: 10, paddingHorizontal: 14, borderRadius: 14, backgroundColor: c.aiSoft, marginTop: 8 }}>
            <Icon name="sparkle" size={16} color={c.aiText} />
            <Txt s={13} w={600} color={c.aiText}>{`${asst} filled this in from what you said`}</Txt>
          </Rise>
        ) : null}

        <FieldLabel>Who</FieldLabel>
        <Bump bump={bump} from={0.97}>
          {devicePick && !contact && !picking ? (
            <Press testID="who" onPress={() => setPicking(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 20, backgroundColor: c.surface, boxShadow: shadow }}>
              <Avatar hue={hueOf(devicePick.name)} initials={isTyped ? '#' : initialsOf(devicePick.name)} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Txt s={16} w={700} numberOfLines={1}>{devicePick.name}</Txt>
                <Txt s={13} tabular color={c.muted} numberOfLines={1}>{isTyped ? 'Number you typed' : `${formatPhone(devicePick.phone)} · From this phone`}</Txt>
              </View>
              <Txt s={14} w={600} color={c.brandText}>Change</Txt>
            </Press>
          ) : contact && !picking ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Press testID="who" onPress={() => setPicking(true)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 20, backgroundColor: c.surface, boxShadow: shadow }}>
                <Avatar hue={contact.hue} initials={contact.initials} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Txt s={16} w={700} numberOfLines={1}>{contact.name}</Txt>
                    {contact.vipBypass ? <Icon name="star" size={13} color={c.ai} /> : null}
                  </View>
                  <Txt s={13} tabular color={c.muted} numberOfLines={1}>
                    {`${contact.phoneDisplay}${contact.tag ? ` · ${contact.tag}` : ''}${contact.category && contact.category !== 'PERSONAL' ? ` · ${CONTACT_CATEGORY_INFO[contact.category].label}` : ''}`}
                  </Txt>
                </View>
                <Txt s={14} w={600} color={c.brandText}>Change</Txt>
              </Press>
              <Press
                testID="who-timeline"
                onPress={() => nav.go('contact', { contactId: contact.id })}
                accessibilityLabel={`Open ${contact.name} memories & timeline`}
                style={{ width: 46, height: 64, borderRadius: 18, backgroundColor: c.surface, boxShadow: shadow, alignItems: 'center', justifyContent: 'center' }}
              >
                <Icon name="user" size={18} color={c.brandText} />
              </Press>
            </View>
          ) : (
            <WhoPicker
              contactId={contactId}
              devicePhone={devicePick?.phone}
              suggestedCategory={params.suggestedCategory ?? undefined}
              onPick={pick}
              onPickPhone={pickDevice}
              onDone={contact || devicePick ? () => setPicking(false) : undefined}
            />
          )}
        </Bump>

        <FieldLabel>{`What should ${asst} get done?`}</FieldLabel>
        <View style={{
          borderRadius: 18, borderWidth: 1.5, borderColor: focus || mic.state === 'recording' ? c.brand : c.line,
          backgroundColor: c.surface, overflow: 'hidden',
        }}>
          <TextInput
            testID="goal"
            value={goal}
            onChangeText={setGoal}
            multiline
            maxLength={600}
            placeholder={mic.state === 'recording' ? 'Listening… speak what you want done' : 'e.g. Ask if they deliver on Sundays and what the charge is'}
            placeholderTextColor={c.muted}
            underlineColorAndroid="transparent"
            accessibilityLabel={`What should ${asst} get done?`}
            onFocus={() => setFocus(true)}
            onBlur={() => setFocus(false)}
            textAlignVertical="top"
            style={{
              minHeight: 82, color: c.ink, paddingTop: 14, paddingBottom: 8, paddingHorizontal: 16, fontSize: 15, lineHeight: 22.5,
              fontFamily: isWeb ? webStack('body', 400) : familyFor('body', 400), outlineStyle: 'none',
            } as object}
          />
          {mic.supported ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', paddingHorizontal: 10, paddingBottom: 10 }}>
              <Press
                testID="goal-mic"
                onPress={() => { void mic.toggle(); }}
                disabled={mic.state === 'transcribing'}
                accessibilityLabel={mic.state === 'recording' ? 'Stop dictating instructions' : 'Dictate instructions by voice'}
                style={{
                  height: 32, paddingHorizontal: 12, borderRadius: 999, flexDirection: 'row', gap: 5, alignItems: 'center',
                  backgroundColor: mic.state === 'recording' ? c.brand : c.brandSoft,
                  opacity: mic.state === 'transcribing' ? 0.65 : 1,
                }}
              >
                <Icon name="mic" size={14} color={mic.state === 'recording' ? c.brandInk : c.brandText} />
                <Txt s={12} w={600} color={mic.state === 'recording' ? c.brandInk : c.brandText}>
                  {mic.state === 'recording' ? 'Listening… Tap to stop' : mic.state === 'transcribing' ? 'Transcribing…' : 'Speak'}
                </Txt>
              </Press>
            </View>
          ) : null}
        </View>
        <PlanCard asst={asst} plan={plan} thinking={thinking} />

        <View style={{ marginTop: 18, gap: 6 }}>
          <Btn lg testID="review" label={busy ? 'Preparing…' : 'Review call'} disabled={!((contactId || devicePick) && plan.length) || thinking || busy} onPress={review} />
          <Txt s={13} align="center" color={c.muted}>Nothing is dialled until you confirm.</Txt>
        </View>

        <FieldLabel>Language</FieldLabel>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {langs.map(([v, label]) => <Sel key={v} label={label} on={lang === v} onPress={() => setLang(v)} testID={`lang-${v}`} />)}
        </View>

        <FieldLabel>While the call is on</FieldLabel>
        <Group r={20}>
          <SwitchRow icon="calls" title="Follow live" sub="Read along and take over any time" value={listen} onChange={setListen} />
          <SwitchRow icon="join" title="Hand over if they ask for me" value={handover} onChange={setHandover} last />
        </Group>

        {(me.data?.plan?.planId ?? 'starter') === 'starter' ? (
          <Press
            testID="newcall-upgrade-banner"
            onPress={() => nav.go('upgrade', { focusPlan: 'individual' }, { t: 'up' })}
            style={{
              marginTop: 16,
              paddingVertical: 11,
              paddingHorizontal: 14,
              borderRadius: 16,
              backgroundColor: c.aiSoft,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
              <Icon name="crown" size={15} color={c.aiText} />
              <Txt s={12} w={600} color={c.aiText} numberOfLines={1}>
                {`${me.data?.plan?.remainingMinutes ?? 15} AI mins left on Starter · Get ~150–200 calls/mo for ₹199`}
              </Txt>
            </View>
            <Icon name="chev" size={14} color={c.aiText} />
          </Press>
        ) : null}
      </Pad>
    </TabScreen>
  );
}

