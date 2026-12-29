import { useState } from 'react';
import { View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { Icon, Logo, type IconName } from '@/components/Icon';
import { Txt } from '@/components/Txt';
import { Switch } from '@/components/Switch';
import { Check } from '@/components/Choice';
import { Btn, Card, Pill } from '@/components/ui';
import { FlowScreen, H1, Lead, ObHead, Pad } from '@/components/layout';
import { Rise } from '@/components/Rise';
import { useLayer } from '@/layer/LayerContext';
import { useNav } from '@/nav/NavContext';
import { useTheme } from '@/theme';
import { errorText } from '@/lib/api/client';
import { completeOnboarding, qk } from '@/lib/api/queries';
import { readDeviceContacts } from '@/lib/deviceContacts';
import { useMicPermission } from '@/lib/micPermission';
import { ensureNativeMicPermission } from '@/lib/voice';
import { setDraft, useDraft, type Draft } from './draft';

type PermKey = keyof Draft['permissions'];
const PERMS: [PermKey, IconName, string, string, boolean?][] = [
  ['screen', 'shield', 'Screen calls', 'Lets Callmate answer unknown numbers before your phone rings.', true],
  ['contacts', 'book', 'Contacts', 'Pick anyone on your phone to call. Only people you call are saved to Callmate.'],
  ['mic', 'mic', 'Microphone', 'So you can listen in or join a call Callmate is on.'],
  ['notif', 'bell', 'Notifications', 'Summaries and “needs you” alerts after each call.'],
];

export function PermissionsScreen() {
  const { c } = useTheme();
  const nav = useNav();
  const layer = useLayer();
  const qc = useQueryClient();
  const d = useDraft();
  const [busy, setBusy] = useState(false);
  const micPerm = useMicPermission();

  const setPerm = (k: PermKey, v: boolean) => setDraft(x => ({ permissions: { ...x.permissions, [k]: v } }));

  const toggleMic = async (v: boolean) => {
    if (!v) { setPerm('mic', false); return; }
    const ok = await ensureNativeMicPermission(micPerm);
    if (ok) setPerm('mic', true);
  };

  /** Asks Android/iOS for READ_CONTACTS so the phone's contacts can be picked when calling. Nothing is uploaded. */
  const toggleContacts = async (v: boolean) => {
    if (!v) { setPerm('contacts', false); return; }
    const res = await readDeviceContacts();
    // No native module (Expo Go / web): keep the user's intent.
    if (res.ok || res.reason === 'unavailable') setPerm('contacts', true);
    else if (res.reason === 'failed') layer.toast(`Couldn’t read this phone’s contacts: ${res.detail}`, 'alert');
    else layer.toast('Contacts stay off. You can still add contacts by hand in You → Contacts.', 'alert');
  };

  /** Android's call-screening role prompt (RoleManager ROLE_CALL_SCREENING), shown as the system dialog. */
  const askRole = (then?: () => void) => layer.openSheet(close => (
    <View>
      <Logo />
      <View style={{ marginTop: 14 }}><Txt w={600} s={19} lh={1.3}>Set Callmate as your default caller ID & spam app?</Txt></View>
      <Txt s={14} color={c.muted} style={{ marginTop: 8 }}>Callmate will be able to see who’s calling and answer calls from unknown numbers for you.</Txt>
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 4, marginTop: 16 }}>
        <Btn kind="link" label="Cancel" onPress={close} />
        <Btn kind="link" label="Set as default" testID="role-ok" onPress={() => { close(); setPerm('screen', true); then?.(); }} />
      </View>
    </View>
  ), { dialog: true });

  const allowAll = () => {
    // One system prompt at a time.
    const rest = async () => {
      await toggleContacts(true);
      await toggleMic(true);
      setPerm('notif', true); // A draft flag for now.
      setDraft({ consent: true });
    };
    if (d.permissions.screen) void rest(); else askRole(() => { void rest(); });
  };

  const next = async () => {
    setBusy(true);
    try {
      const me = await completeOnboarding({
        languages: d.languages, defaultLanguage: d.defaultLanguage, voice: d.voice,
        assistantName: d.assistantName?.trim() || null, permissions: d.permissions, consent: true,
      });
      qc.setQueryData(qk.me, me);
      nav.go('ready');
    } catch (e) { layer.toast(errorText(e), 'alert'); } finally { setBusy(false); }
  };

  return (
    <FlowScreen
      header={<ObHead step={3} />}
      footer={<>
        <Btn lg testID="perm-next" label="Continue" disabled={!(d.permissions.screen && d.consent) || busy} onPress={next} />
        <Btn kind="link" label="Allow all" testID="perm-all" onPress={allowAll} />
      </>}
    >
      <Pad>
        <H1>Let Callmate handle your calls</H1>
        <Lead>Each permission says what it’s for. You can change them any time in Android settings.</Lead>
        <Card style={{ marginTop: 20, overflow: 'hidden' }}>
          {PERMS.map(([k, icon, title, desc, req], i) => (
            <Rise key={k} i={i} style={{
              flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 16,
              borderBottomWidth: i < PERMS.length - 1 ? 1 : 0, borderBottomColor: c.line,
            }}>
              <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: c.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={icon} size={20} color={c.brandText} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  <Txt s={15} w={600}>{title}</Txt>
                  {req ? (
                    <View style={{ backgroundColor: c.aiSoft, paddingVertical: 1, paddingHorizontal: 6, borderRadius: 6 }}>
                      <Txt s={10} w={700} ls={0.06} upper color={c.aiText}>Required</Txt>
                    </View>
                  ) : null}
                </View>
                <Txt s={13} lh={1.4} color={c.muted} style={{ marginTop: 2 }}>{desc}</Txt>
              </View>
              <Switch
                testID={`perm-${k}`}
                label={title}
                value={d.permissions[k]}
                onChange={v => {
                  if (k === 'screen' && v) askRole();
                  else if (k === 'mic') void toggleMic(v);
                  else if (k === 'contacts') void toggleContacts(v);
                  else setPerm(k, v);
                }}
              />
            </Rise>
          ))}
        </Card>
        <Rise i={4} style={{ marginTop: 14, borderRadius: 22, borderWidth: 1, borderColor: c.line, padding: 16, backgroundColor: c.surface }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <Txt s={15} w={600}>Recording and transcripts</Txt>
            <Pill icon="globe" label="India" />
          </View>
          <Txt s={13} color={c.muted} style={{ marginTop: 6 }}>
            Callmate tells every caller the call may be recorded. Transcripts are kept for 30 days and audio for 7 days. You can change this in You → Privacy.
          </Txt>
          <Check testID="consent" on={d.consent} label="I understand and agree" onPress={() => setDraft({ consent: !d.consent })} />
        </Rise>
      </Pad>
    </FlowScreen>
  );
}
