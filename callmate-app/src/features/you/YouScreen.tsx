import { useState } from 'react';
import { Platform, ScrollView, Share, TextInput, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated from 'react-native-reanimated';
import { useQueryClient } from '@tanstack/react-query';
import {
  assistantNameOf, AVAILABILITY_INFO, CONTACT_CATEGORIES, CONTACT_CATEGORY_INFO, isDemoContact, LANG, PLAN_BY_ID,
  VOICES, voiceName, type Contact, type ContactCategory, type PlanId, type Settings,
} from '@callmate/shared';
import { OptRow, Sel } from '@/components/Choice';
import { Icon } from '@/components/Icon';
import { Press } from '@/components/Press';
import { Rise } from '@/components/Rise';
import { Txt } from '@/components/Txt';
import { Avatar, Btn, Card, Dots, Group, SecLabel } from '@/components/ui';
import { Fine, Pad, TabScreen } from '@/components/layout';
import { CancelBtn, Grab, SheetTitle } from '@/layer/LayerProvider';
import { useLayer } from '@/layer/LayerContext';
import { useNav } from '@/nav/NavContext';
import { gold, isWeb, night, useTheme } from '@/theme';
import { familyFor, webStack } from '@/theme/fonts';
import { CSS_EASE, ms, useMotionK } from '@/theme/motion';
import { errorText } from '@/lib/api/client';
import { setToken } from '@/lib/api/session';
import {
  clearDemoContacts, createContact, deleteCallData, exportData,
  invalidateCallData, invalidateContacts, normalizeIndianPhone,
  simulateIncoming, useActionHub, useBusinessProfile, useCalls, useContacts, useMe, useSettingsPatch,
} from '@/lib/api/queries';
import { readDeviceContacts, type DeviceContact } from '@/lib/deviceContacts';
import { importContactsInBatches } from '@/lib/importContacts';
import { useShowIncoming } from '@/features/screening/IncomingContext';
import { ActionRow, LockRow, NavRow, SegRow, SwitchRow } from './rows';

type Rules = Settings['rules'];
type RuleKey = keyof Rules;

const ruleOptions = (asst: string): Record<RuleKey, [string, [string, string, string][]]> => ({
  unknown: ['Unknown numbers', [
    ['answer', `${asst} answers first`, `${asst} finds out why they’re calling, then asks you what to do.`],
    ['message', 'Take a message', 'Doesn’t disturb you. You get the message after.'],
    ['ring', 'Ring me', 'Unknown numbers ring your phone as usual.'],
  ]],
  contacts: ['Your contacts', [
    ['ring', 'Ring me', 'People you know reach you directly.'],
    ['answer', `${asst} answers first`, 'Useful when you’re busy or driving.'],
  ]],
  spam: ['Suspected spam', [
    ['block', 'Block silently', `${asst} ends the call and reports the number.`],
    ['answer', `${asst} answers first`, 'Let it talk to them in case it’s genuine.'],
    ['ring', 'Ring me', 'Show a spam warning and ring as usual.'],
  ]],
});

/** '22:00' → '10 PM' */
const hour12 = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  const s = h >= 12 ? 'PM' : 'AM', hh = h % 12 || 12;
  return m ? `${hh}:${String(m).padStart(2, '0')} ${s}` : `${hh} ${s}`;
};

export function YouScreen() {
  const { c } = useTheme();
  const nav = useNav();
  const layer = useLayer();
  const qc = useQueryClient();
  const me = useMe();
  const calls = useCalls();
  const contacts = useContacts('');
  const biz = useBusinessProfile();
  const hub = useActionHub();
  const patch = useSettingsPatch();
  const showIncoming = useShowIncoming();
  const K = useMotionK();
  const [confirmDel, setConfirmDel] = useState(false);
  const [deleting, setDeleting] = useState(false);

  if (!me.data) {
    return (
      <TabScreen title="You">
        <Pad>
          <Card r={22} style={{ marginTop: 10, padding: 28, alignItems: 'center', gap: 12 }}>
            <Dots color={c.brand} />
            <Txt s={14} color={c.muted}>Loading your profile…</Txt>
          </Card>
        </Pad>
      </TabScreen>
    );
  }
  const { user, settings: s } = me.data;
  const asst = assistantNameOf(s);
  const opts = ruleOptions(asst);
  const set = (p: Partial<Settings>, msg?: string, icon?: Parameters<typeof layer.toast>[1]) => patch.mutate(p, {
    onSuccess: () => { if (msg) layer.toast(msg, icon); },
    onError: e => layer.toast(errorText(e), 'alert'),
  });
  const ruleLabel = (k: RuleKey) => opts[k][1].find(o => o[0] === s.rules[k])?.[1] ?? '';

  const openRule = (k: RuleKey) => {
    const [title, list] = opts[k];
    layer.openSheet(close => (
      <RuleSheet title={title} options={list} current={s.rules[k]} close={close}
        onPick={v => set({ rules: { ...s.rules, [k]: v } as Rules }, 'Saved')} />
    ));
  };

  const doExport = async () => {
    try {
      const data = await exportData();
      const json = JSON.stringify(data, null, 2);
      if (Platform.OS === 'web') {
        const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url; a.download = 'callmate-export.json'; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else {
        await Share.share({ title: 'Callmate data export', message: json });
      }
      layer.toast('Your data export is ready', 'box');
    } catch (e) { layer.toast(errorText(e), 'alert'); }
  };

  const doDelete = async () => {
    setDeleting(true);
    try {
      const r = await deleteCallData();
      setConfirmDel(false);
      invalidateCallData(qc);
      layer.toast(r.deletedCalls === 1 ? 'Deleted 1 call' : `Deleted ${r.deletedCalls} calls`, 'trash');
    } catch (e) { layer.toast(errorText(e), 'alert'); } finally { setDeleting(false); }
  };

  const simulate = async (kind: 'unknown' | 'spam') => {
    try { showIncoming(await simulateIncoming(kind)); } catch (e) { layer.toast(errorText(e), 'alert'); }
  };

  const n = calls.data?.counts.all ?? 0;
  const plan = me.data.plan;
  const planId: PlanId = plan?.planId ?? 'starter';
  const planDef = PLAN_BY_ID[planId] ?? PLAN_BY_ID.starter;
  const totalMins = plan?.totalMinutes ?? planDef.aiMinutesPerMonth;
  const remMins = plan?.remainingMinutes ?? totalMins;
  const usedMins = plan?.usedMinutes ?? 0;
  const pctLeft = totalMins > 0 ? Math.max(6, Math.round((remMins / totalMins) * 100)) : 100;

  return (
    <TabScreen title="You">
      <Pad>
        <Rise>
          <Card style={{ flexDirection: 'row', gap: 14, alignItems: 'center', padding: 16, marginTop: 10 }}>
            <View style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: c.brand, alignItems: 'center', justifyContent: 'center' }}>
              <Txt f="display" w={600} s={22} lh={1.2} color={c.brandInk}>{user.initials}</Txt>
            </View>
            <View style={{ flex: 1 }}>
              <Txt s={17} w={700}>{user.displayName}</Txt>
              <Txt s={13} color={c.muted}>{`${user.phoneMasked} · India`}</Txt>
            </View>
            <Press
              testID="you-plan-badge"
              scaleTo={0.95}
              onPress={() => nav.go('upgrade', {}, { t: 'up' })}
              style={{
                height: 30, paddingHorizontal: 11, borderRadius: 999,
                backgroundColor: gold.velvet2, borderWidth: 1, borderColor: gold.border,
                flexDirection: 'row', alignItems: 'center', gap: 5,
              }}
            >
              <Icon name="crown" size={13} color={gold.light} />
              <Txt f="display" w={700} s={12} color={gold.champagne}>{planDef.name}</Txt>
            </Press>
          </Card>
        </Rise>

        {/* Golden Touch Subscription & Live Usage Card */}
        <Rise i={1}>
          <Press
            testID="you-upgrade-card"
            scaleTo={0.985}
            onPress={() => nav.go('upgrade', {}, { t: 'up' })}
            style={{
              marginTop: 14,
              borderRadius: 24,
              overflow: 'hidden',
              borderWidth: 1.5,
              borderColor: gold.border,
              boxShadow: '0 12px 32px rgba(232,157,40,0.18), 0 2px 8px rgba(0,0,0,0.25)',
            }}
          >
            <LinearGradient
              colors={['#231907', '#151107', '#0E1A17']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={{ padding: 16 }}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                    <Icon name="crown" size={15} color={gold.bright} />
                    <Txt f="display" w={700} s={16} color={gold.champagne}>
                      {planId === 'starter' ? 'Upgrade to Callmate Gold' : `Callmate ${planDef.name}`}
                    </Txt>
                  </View>
                  <Txt s={12} color={night.nightMuted} style={{ marginTop: 3 }}>
                    {planId === 'starter'
                      ? 'Unlock 100–300 AI mins (~150–600 calls/mo), all 8 languages & live listen'
                      : `${planDef.totalCallsEstimate} · Billed per second · Unlimited Spam Shield`}
                  </Txt>
                </View>
                <LinearGradient
                  colors={[...gold.buttonGradient]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={{ height: 34, paddingHorizontal: 13, borderRadius: 999, flexDirection: 'row', alignItems: 'center', gap: 5 }}
                >
                  <Txt f="display" w={700} s={12} color={gold.inkOnGold}>
                    {planId === 'starter' ? 'Upgrade' : 'Manage'}
                  </Txt>
                  <Icon name="chev" size={13} color={gold.inkOnGold} />
                </LinearGradient>
              </View>

              <View style={{ marginTop: 14 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                  <Txt s={12} w={600} color={gold.light}>
                    {`${remMins} of ${totalMins} AI mins left this month`}
                  </Txt>
                  <Txt f="mono" s={11} tabular color={night.nightMuted}>
                    {`${usedMins}m used`}
                  </Txt>
                </View>
                <View style={{ height: 7, borderRadius: 4, backgroundColor: night.night3, overflow: 'hidden' }}>
                  <LinearGradient
                    colors={[...gold.buttonGradient]}
                    start={{ x: 0, y: 0.5 }}
                    end={{ x: 1, y: 0.5 }}
                    style={{ height: '100%', borderRadius: 4, width: `${pctLeft}%` }}
                  />
                </View>
              </View>
            </LinearGradient>
          </Press>
        </Rise>

        <SecLabel label="Assistant" />
        <Rise i={1}><Group>
          <NavRow
            icon="vol"
            title="Voice & assistant name"
            sub={`${asst} · ${VOICES.find(v => v.id === s.voice)?.name ?? 'Diya'} (${VOICES.find(v => v.id === s.voice)?.desc ?? ''})`}
            onPress={() => nav.go('voice', { fromPrefs: true })}
          />
          <NavRow
            icon="edit"
            title="Callers hear name"
            testID="you-rename-assistant"
            sub={s.assistantName ? `Custom name “${s.assistantName}” (tap to rename or reset)` : `Using voice name (${voiceName(s.voice)}) · tap to set a custom name like Jessi`}
            onPress={() => layer.openSheet(close => (
              <RenameAssistantSheet
                currentName={s.assistantName ?? ''}
                voiceDefault={voiceName(s.voice)}
                onSave={name => set({ assistantName: name }, name ? `Callers will now hear “${name}”` : `Reset to ${voiceName(s.voice)}`, 'sparkle')}
                close={close}
              />
            ))}
          />
          <NavRow icon="globe" title="Languages" sub={s.languages.map(l => LANG[l].native).join(' · ')} onPress={() => nav.go('lang', { fromPrefs: true })} last />
        </Group></Rise>

        <SecLabel label="Solopreneur & Business" />
        <Rise i={1}><Group>
          <NavRow
            icon="briefcase"
            title="My Business Feed"
            testID="you-business-feed"
            sub={
              biz.data?.profile
                ? `${biz.data.profile.businessName} · ${biz.data.items.filter(f => f.active).length} active items${biz.data.profile.enabled ? '' : ' (paused)'}`
                : `Teach ${asst} your services, hours & FAQs`
            }
            onPress={() => nav.go('business')}
          />
          <NavRow
            icon="clock"
            title="Action Hub & Callbacks"
            testID="you-action-hub"
            sub={
              hub.data
                ? `${hub.data.counts.callbacksDue + hub.data.counts.callbacksSuggested} callbacks · ${hub.data.counts.openFollowUps} follow-ups · ${AVAILABILITY_INFO[s.availabilityMode].label}`
                : 'Callbacks, reminders & open follow-ups'
            }
            onPress={() => nav.go('actionhub')}
          />
          <NavRow
            icon="user"
            title="Contacts & Memories"
            testID="you-contacts-memories"
            sub={
              contacts.data?.items.length
                ? `${contacts.data.items.length} contacts · ${contacts.data.items.filter(ct => ct.vipBypass).length} VIP ring-through`
                : 'Categorise clients, leads, tone & saved notes'
            }
            onPress={() => layer.openSheet(close => (
              <ContactsSheet
                contacts={contacts.data?.items ?? []}
                close={close}
                onSelect={id => { close(); nav.go('contact', { contactId: id }); }}
                onCreated={id => {
                  invalidateContacts(qc);
                  close();
                  nav.go('contact', { contactId: id });
                }}
              />
            ))}
            last
          />
        </Group></Rise>

        <SecLabel label="When someone calls" />
        <Rise i={2}><Group>
          <NavRow icon="shield" title="Unknown numbers" sub={ruleLabel('unknown')} onPress={() => openRule('unknown')} testID="rule-unknown" />
          <NavRow icon="book" title="Your contacts" sub={ruleLabel('contacts')} onPress={() => openRule('contacts')} />
          <NavRow icon="ban" title="Suspected spam" sub={ruleLabel('spam')} onPress={() => openRule('spam')} />
          <SwitchRow icon="moon" title="Quiet hours" sub={`${hour12(s.quietHours.start)} – ${hour12(s.quietHours.end)} · ${asst} takes messages`}
            value={s.quietHours.enabled} onChange={v => set({ quietHours: { ...s.quietHours, enabled: v } })} last testID="quiet-switch" />
        </Group></Rise>

        <SecLabel label={`Calls ${asst} makes`} />
        <Rise i={3}><Group>
          <LockRow icon="phone" title="Ask me before every call" sub="Hold to confirm" value="Always" />
          <SwitchRow icon="calls" title="Follow live by default" sub="Read the call as it happens" value={s.listenLive} onChange={v => set({ listenLive: v })} />
          <SwitchRow icon="join" title="Hand over when asked for me" sub={`${asst} offers to connect you`} value={s.handover} onChange={v => set({ handover: v })} last />
        </Group></Rise>

        <SecLabel label="Privacy and consent" />
        <Rise i={4}><Group>
          <LockRow icon="sparkle" title="Say it’s an AI at the start" sub="On every call, in the caller’s language" value="Always on" />
          <LockRow icon="alert" title="Recording notice" sub="Required for calls in India" value="Always on" />
          <SegRow icon="clock" title="Keep transcripts" value={s.retentionDays}
            options={[[7, '7 days'], [30, '30 days'], [90, '90 days']]}
            onChange={v => set({ retentionDays: v }, `Transcripts kept for ${v} days`, 'clock')} />
          <SwitchRow icon="wave" title="Keep call audio for 7 days" sub="Off keeps transcripts only" value={s.keepAudio} onChange={v => set({ keepAudio: v })} />
          <ActionRow icon="box" title="Export your data" sub="Profile, settings, calls and transcripts as JSON" onPress={doExport} testID="export" />
          <ActionRow icon="trash" title="Delete all call data" sub="Transcripts, summaries and audio" danger onPress={() => setConfirmDel(v => !v)} last={!confirmDel} testID="delete" />
          {confirmDel && (
            <Animated.View style={{
              paddingHorizontal: 16, paddingBottom: 14, gap: 10,
              animationName: { from: { opacity: 0 }, to: { opacity: 1 } }, animationDuration: ms(200 * K), animationTimingFunction: CSS_EASE,
            }}>
              <Txt s={13} color={c.muted}>{`This deletes ${n} calls with their transcripts, summaries and audio. It can’t be undone.`}</Txt>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Btn kind="soft" label="Cancel" style={{ flex: 1 }} onPress={() => setConfirmDel(false)} />
                <Btn kind="danger" label={deleting ? 'Deleting…' : 'Delete everything'} testID="delete-yes" disabled={deleting} style={{ flex: 1 }} onPress={doDelete} />
              </View>
            </Animated.View>
          )}
        </Group></Rise>
        <Fine style={{ marginTop: 14 }}>Contacts are matched on your phone. Call data is encrypted and never used to train models without your permission.</Fine>

        <SecLabel label="Account" />
        <Group>
          <ActionRow icon="back" title="Sign out" sub="Sign out of this device" onPress={() => setToken(null)} last testID="sign-out-row" />
        </Group>

        {__DEV__ ? (
          <>
            <SecLabel label="Developer · Simulate a call" />
            <Group>
              <ActionRow icon="phone" title="Unknown caller" sub={`${asst} screens a courier at the gate`} onPress={() => simulate('unknown')} testID="sim-unknown" />
              <ActionRow icon="ban" title="Spam call" sub="A flagged credit-card sales number" onPress={() => simulate('spam')} testID="sim-spam" last />
            </Group>
          </>
        ) : null}
      </Pad>
    </TabScreen>
  );
}

function RuleSheet({ title, options, current, onPick, close }: {
  title: string; options: [string, string, string][]; current: string; onPick: (v: string) => void; close: () => void;
}) {
  const [v, setV] = useState(current);
  return (
    <View>
      <Grab />
      <SheetTitle>{title}</SheetTitle>
      <View style={{ marginTop: 16, gap: 8 }} accessibilityRole="radiogroup">
        {options.map(([val, label, desc]) => (
          <OptRow key={val} label={label} desc={desc} on={v === val} onPress={() => {
            setV(val);
            setTimeout(() => { onPick(val); close(); }, 240);
          }} />
        ))}
      </View>
      <CancelBtn onPress={close} />
    </View>
  );
}

function RenameAssistantSheet({ currentName, voiceDefault, onSave, close }: {
  currentName: string;
  voiceDefault: string;
  onSave: (name: string | null) => void;
  close: () => void;
}) {
  const { c } = useTheme();
  const [name, setName] = useState(currentName);
  const trimmed = name.trim();
  return (
    <View>
      <Grab />
      <SheetTitle>Name your AI assistant</SheetTitle>
      <Txt s={13} color={c.muted} style={{ marginTop: 6 }}>
        {`Callers will hear “Hi, I'm ${trimmed || voiceDefault}…” on every call while still using the ${voiceDefault} voice and AI disclosure.`}
      </Txt>
      <TextInput
        testID="rename-assistant-input"
        value={name}
        onChangeText={t => setName(t.slice(0, 24))}
        placeholder={`e.g. Jessi (leave blank for ${voiceDefault})`}
        placeholderTextColor={c.muted}
        maxLength={24}
        style={{
          marginTop: 14, height: 46, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1.5, borderColor: c.brand,
          color: c.ink, backgroundColor: c.surface, fontSize: 15,
          fontFamily: isWeb ? webStack('body', 500) : familyFor('body', 500),
        } as object}
      />
      <View style={{ marginTop: 14, gap: 8 }}>
        <Btn lg label={trimmed ? `Save as “${trimmed}”` : `Use voice default (${voiceDefault})`} onPress={() => { onSave(trimmed || null); close(); }} />
        {currentName ? (
          <Btn kind="soft" label={`Reset to ${voiceDefault}`} onPress={() => { onSave(null); close(); }} />
        ) : null}
      </View>
      <CancelBtn onPress={close} />
    </View>
  );
}

function parseBatchContactsText(raw: string, category: ContactCategory): { name: string; phone: string; category: ContactCategory }[] {
  const out: { name: string; phone: string; category: ContactCategory }[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const phoneMatch = trimmed.match(/(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}|\+?[1-9]\d{7,14}/);
    if (!phoneMatch) continue;
    const normalizedPhone = normalizeIndianPhone(phoneMatch[0]);
    if (!/^(?:\+91\d{10}|\+(?!91)[1-9]\d{7,14})$/.test(normalizedPhone)) continue;
    const namePart = trimmed
      .replace(phoneMatch[0], '')
      .replace(/^[\s,\-–:|]+|[\s,\-–:|]+$/g, '')
      .trim();
    if (namePart.length >= 1) {
      out.push({ name: namePart.slice(0, 80), phone: normalizedPhone, category });
    }
  }
  return out;
}

export function ContactsSheet({ contacts, onSelect, onCreated, onChanged, close }: {
  contacts: Contact[];
  onSelect: (id: string) => void;
  onCreated: (id: string) => void;
  onChanged?: () => void;
  close: () => void;
}) {
  const { c } = useTheme();
  const layer = useLayer();
  const qc = useQueryClient();
  const [mode, setMode] = useState<'list' | 'add' | 'import' | 'device'>('list');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [tag, setTag] = useState('');
  const [category, setCategory] = useState<ContactCategory>('CLIENT');
  const [batchText, setBatchText] = useState('');
  const [replaceDemo, setReplaceDemo] = useState(true);
  const [busy, setBusy] = useState(false);
  const [deviceContacts, setDeviceContacts] = useState<DeviceContact[]>([]);
  const [deviceQuery, setDeviceQuery] = useState('');
  const [chosen, setChosen] = useState<Set<string>>(new Set());

  const demoCount = contacts.filter(isDemoContact).length;
  const normalizedPhone = normalizeIndianPhone(phone);
  const phoneValid = /^(?:\+91\d{10}|\+(?!91)[1-9]\d{7,14})$/.test(normalizedPhone);

  const submitSingle = async () => {
    if (!name.trim() || !phoneValid) return;
    setBusy(true);
    try {
      const created = await createContact({
        name: name.trim(),
        phone: normalizedPhone,
        tag: tag.trim() || undefined,
        category,
      });
      layer.toast(`Added ${created.name}`, 'check');
      onCreated(created.id);
    } catch (e) {
      layer.toast(errorText(e), 'alert');
    } finally {
      setBusy(false);
    }
  };

  const handleClearDemo = async () => {
    setBusy(true);
    try {
      const res = await clearDemoContacts();
      invalidateContacts(qc);
      onChanged?.();
      layer.toast(res.deletedContacts > 0 ? `Removed ${res.deletedContacts} demo contacts` : 'No demo contacts found', 'trash');
    } catch (e) {
      layer.toast(errorText(e), 'alert');
    } finally {
      setBusy(false);
    }
  };

  const importInBatches = (rows: { name: string; phone: string; category: ContactCategory }[]) => importContactsInBatches(rows, replaceDemo);

  const handleDevicePicker = async () => {
    setBusy(true);
    // 1. Native address book (Android / iOS)
    const res = await readDeviceContacts();
    if (res.ok) {
      setBusy(false);
      if (!res.contacts.length) {
        layer.toast('No contacts with a dialable number on this phone', 'alert');
        setMode('import');
        return;
      }
      setDeviceContacts(res.contacts);
      setChosen(new Set(res.contacts.map(ct => ct.phone)));
      setDeviceQuery('');
      setMode('device');
      return;
    }
    if (res.reason === 'denied') {
      setBusy(false);
      layer.toast('Allow contacts access for Callmate in Android Settings → Apps → Callmate → Permissions', 'alert');
      setMode('import');
      return;
    }

    if (res.reason === 'failed') {
      setBusy(false);
      layer.toast(`Couldn’t read this phone’s contacts: ${res.detail}`, 'alert');
      setMode('import');
      return;
    }

    // 2. Web / Chrome Contact Picker API
    const navContacts = (globalThis.navigator as unknown as {
      contacts?: { select: (props: string[], opts: { multiple: boolean }) => Promise<{ name?: string[]; tel?: string[] }[]> };
    })?.contacts;
    if (navContacts?.select) {
      try {
        const picked = await navContacts.select(['name', 'tel'], { multiple: true });
        const parsed = (picked ?? []).flatMap(p => {
          const n = p.name?.[0]?.trim();
          const t = p.tel?.[0] ? normalizeIndianPhone(p.tel[0]) : '';
          return n && /^(?:\+91\d{10}|\+(?!91)[1-9]\d{7,14})$/.test(t) ? [{ name: n, phone: t, category }] : [];
        });
        if (parsed.length > 0) {
          const out = await importInBatches(parsed);
          invalidateContacts(qc);
          onChanged?.();
          layer.toast(`Imported ${out.imported} contacts`, 'check');
          setMode('list');
          setBusy(false);
          return;
        }
      } catch {
        // Picker dismissed or unsupported: fall through to manual entry.
      }
    }
    // 3. Fallback to batch paste view
    setBusy(false);
    if (Platform.OS !== 'web') {
      layer.toast('This build can’t read the phone’s contacts. Add them here instead.', 'alert');
    }
    setMode('import');
  };

  const submitDeviceImport = async () => {
    const rows = deviceContacts.filter(ct => chosen.has(ct.phone)).map(ct => ({ ...ct, category }));
    if (!rows.length) return;
    setBusy(true);
    try {
      const out = await importInBatches(rows);
      invalidateContacts(qc);
      onChanged?.();
      layer.toast(`Imported ${out.imported} contacts${out.removedDemo ? ` · removed ${out.removedDemo} demo contacts` : ''}`, 'check');
      setDeviceContacts([]);
      setChosen(new Set());
      setMode('list');
    } catch (e) {
      layer.toast(errorText(e), 'alert');
    } finally {
      setBusy(false);
    }
  };

  const submitBatchImport = async () => {
    const parsed = parseBatchContactsText(batchText, category);
    if (!parsed.length) {
      layer.toast('Enter at least one line with Name and 10-digit Indian phone number', 'alert');
      return;
    }
    setBusy(true);
    try {
      const out = await importInBatches(parsed);
      invalidateContacts(qc);
      onChanged?.();
      layer.toast(`Imported ${out.imported} real contacts${out.removedDemo ? ` · removed ${out.removedDemo} demo contacts` : ''}`, 'check');
      setBatchText('');
      setMode('list');
    } catch (e) {
      layer.toast(errorText(e), 'alert');
    } finally {
      setBusy(false);
    }
  };

  const shownDevice = deviceQuery.trim()
    ? deviceContacts.filter(ct => {
        const q = deviceQuery.trim().toLowerCase();
        return ct.name.toLowerCase().includes(q) || ct.phone.includes(q.replace(/[^\d+]/g, ''));
      })
    : deviceContacts;
  const toggleChosen = (p: string) => setChosen(prev => {
    const next = new Set(prev);
    if (next.has(p)) next.delete(p); else next.add(p);
    return next;
  });

  return (
    <View>
      <Grab />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6, gap: 8 }}>
        <SheetTitle>
          {mode === 'add' ? 'New contact' : mode === 'device' ? 'Phone contacts' : mode === 'import' ? 'Import contacts' : 'Contacts & Memories'}
        </SheetTitle>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {mode !== 'list' ? (
            <Press onPress={() => setMode('list')} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: c.surface2 }}>
              <Txt s={12} w={700} color={c.ink}>Back</Txt>
            </Press>
          ) : (
            <>
              <Press
                testID="import-device-contacts-btn"
                disabled={busy}
                onPress={() => { void handleDevicePicker(); }}
                style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: c.surface2 }}
              >
                <Txt s={12} w={700} color={c.ink}>{busy ? 'Reading…' : 'Import'}</Txt>
              </Press>
              <Press onPress={() => setMode('add')} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: c.brandSoft }}>
                <Txt s={12} w={700} color={c.brandText}>+ Add</Txt>
              </Press>
            </>
          )}
        </View>
      </View>

      {mode === 'list' && demoCount > 0 ? (
        <View style={{
          marginTop: 10, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 12,
          backgroundColor: c.aiSoft, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8,
        }}>
          <Txt s={12} color={c.aiText} style={{ flex: 1 }}>
            {`${demoCount} demo contacts present`}
          </Txt>
          <Press
            testID="clear-demo-contacts-btn"
            disabled={busy}
            onPress={() => { void handleClearDemo(); }}
            style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: c.surface }}
          >
            <Txt s={11} w={700} color={c.aiText}>Remove demo contacts</Txt>
          </Press>
        </View>
      ) : null}

      {mode === 'list' && demoCount > 0 && demoCount === contacts.length ? (
        <Btn icon="book" label={busy ? 'Reading…' : 'Import from phone'} testID="import-first-contacts" disabled={busy} onPress={() => { void handleDevicePicker(); }} style={{ marginTop: 10 }} />
      ) : null}

      {mode === 'add' ? (
        <View style={{ marginTop: 14, gap: 10 }}>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Full name (e.g. Ramesh Kumar)"
            placeholderTextColor={c.muted}
            style={{
              height: 44, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: c.line,
              color: c.ink, backgroundColor: c.surface,
              fontFamily: isWeb ? webStack('body', 400) : familyFor('body', 400),
            } as object}
          />
          <TextInput
            value={phone}
            onChangeText={setPhone}
            placeholder="10-digit mobile or +919840011223"
            keyboardType="phone-pad"
            placeholderTextColor={c.muted}
            style={{
              height: 44, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: c.line,
              color: c.ink, backgroundColor: c.surface,
              fontFamily: isWeb ? webStack('body', 400) : familyFor('body', 400),
            } as object}
          />
          <TextInput
            value={tag}
            onChangeText={setTag}
            placeholder="Tag or role (optional, e.g. Client)"
            placeholderTextColor={c.muted}
            style={{
              height: 44, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: c.line,
              color: c.ink, backgroundColor: c.surface,
              fontFamily: isWeb ? webStack('body', 400) : familyFor('body', 400),
            } as object}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {CONTACT_CATEGORIES.map(cat => (
              <Sel key={cat} label={CONTACT_CATEGORY_INFO[cat].label} on={category === cat} onPress={() => setCategory(cat)} />
            ))}
          </View>
          <Btn lg label={busy ? 'Saving…' : 'Save & open timeline'} disabled={busy || !name.trim() || !phoneValid} onPress={() => { void submitSingle(); }} />
        </View>
      ) : mode === 'device' ? (
        <View style={{ marginTop: 12, gap: 10 }}>
          <Txt s={12} color={c.muted}>
            {`${deviceContacts.length} contacts on this phone. Pick who Callmate should recognise: they ring you straight through, and you can send your assistant to call them.`}
          </Txt>
          <TextInput
            testID="device-contacts-search"
            value={deviceQuery}
            onChangeText={setDeviceQuery}
            placeholder="Search name or number"
            placeholderTextColor={c.muted}
            autoCorrect={false}
            style={{
              height: 42, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: c.line,
              color: c.ink, backgroundColor: c.surface,
              fontFamily: isWeb ? webStack('body', 400) : familyFor('body', 400),
            } as object}
          />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <Txt s={12} w={600} color={c.muted}>{`${chosen.size} selected`}</Txt>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <Press
                testID="device-select-all"
                onPress={() => setChosen(new Set(deviceContacts.map(ct => ct.phone)))}
                style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: c.surface2 }}
              >
                <Txt s={11} w={700} color={c.ink}>Select all</Txt>
              </Press>
              <Press
                onPress={() => setChosen(new Set())}
                style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: c.surface2 }}
              >
                <Txt s={11} w={700} color={c.ink}>Clear</Txt>
              </Press>
            </View>
          </View>
          <ScrollView style={{ maxHeight: 260 }} keyboardShouldPersistTaps="handled">
            {shownDevice.length ? shownDevice.map((ct, i) => {
              const on = chosen.has(ct.phone);
              return (
                <Press
                  key={ct.phone}
                  onPress={() => toggleChosen(ct.phone)}
                  activeBg={c.surface2}
                  style={{
                    flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 6,
                    borderBottomWidth: i < shownDevice.length - 1 ? 1 : 0, borderBottomColor: c.line,
                  }}
                >
                  <View style={{
                    width: 20, height: 20, borderRadius: 6, borderWidth: 1.5,
                    borderColor: on ? c.brand : c.line, backgroundColor: on ? c.brand : 'transparent',
                    alignItems: 'center', justifyContent: 'center',
                  }}>
                    {on ? <Icon name="check" size={13} color={c.brandInk} /> : null}
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Txt s={14} w={600} numberOfLines={1}>{ct.name}</Txt>
                    <Txt s={12} color={c.muted} numberOfLines={1}>{ct.phone}</Txt>
                  </View>
                </Press>
              );
            }) : (
              <Txt s={13} color={c.muted} align="center" style={{ paddingVertical: 18 }}>No contact matches that search.</Txt>
            )}
          </ScrollView>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {CONTACT_CATEGORIES.map(cat => (
              <Sel key={cat} label={CONTACT_CATEGORY_INFO[cat].label} on={category === cat} onPress={() => setCategory(cat)} />
            ))}
          </View>
          {demoCount > 0 ? (
            <Press onPress={() => setReplaceDemo(v => !v)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 }}>
              <View style={{
                width: 20, height: 20, borderRadius: 6, borderWidth: 1.5,
                borderColor: replaceDemo ? c.brand : c.line,
                backgroundColor: replaceDemo ? c.brand : 'transparent',
                alignItems: 'center', justifyContent: 'center',
              }}>
                {replaceDemo ? <Icon name="check" size={13} color={c.brandInk} /> : null}
              </View>
              <Txt s={13} color={c.ink}>{`Also remove ${demoCount} seeded demo contacts`}</Txt>
            </Press>
          ) : null}
          <Btn
            lg
            testID="device-import-submit"
            label={busy ? 'Importing…' : chosen.size ? `Import ${chosen.size} contact${chosen.size === 1 ? '' : 's'}` : 'Pick at least one contact'}
            disabled={busy || chosen.size === 0}
            onPress={() => { void submitDeviceImport(); }}
          />
          <Txt s={11} color={c.muted}>Only the contacts you pick leave your phone. Nothing else from your address book is uploaded.</Txt>
        </View>
      ) : mode === 'import' ? (
        <View style={{ marginTop: 12, gap: 10 }}>
          <Txt s={12} color={c.muted}>
            Paste one contact per line (Name, 10-digit mobile). Example:{'\n'}Ramesh Kumar, 98400 11223{'\n'}Priya Sharma - +91 98201 55443
          </Txt>
          <TextInput
            value={batchText}
            onChangeText={setBatchText}
            placeholder={'Ramesh Kumar, 98400 11223\nAnita Verma, 98111 22334'}
            placeholderTextColor={c.muted}
            multiline
            style={{
              minHeight: 110, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: c.line,
              color: c.ink, backgroundColor: c.surface, fontSize: 13,
              fontFamily: isWeb ? webStack('body', 400) : familyFor('body', 400),
            } as object}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {CONTACT_CATEGORIES.map(cat => (
              <Sel key={cat} label={CONTACT_CATEGORY_INFO[cat].label} on={category === cat} onPress={() => setCategory(cat)} />
            ))}
          </View>
          {demoCount > 0 ? (
            <Press
              onPress={() => setReplaceDemo(v => !v)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 }}
            >
              <View style={{
                width: 20, height: 20, borderRadius: 6, borderWidth: 1.5,
                borderColor: replaceDemo ? c.brand : c.line,
                backgroundColor: replaceDemo ? c.brand : 'transparent',
                alignItems: 'center', justifyContent: 'center',
              }}>
                {replaceDemo ? <Icon name="check" size={13} color={c.brandInk} /> : null}
              </View>
              <Txt s={13} color={c.ink}>{`Also remove ${demoCount} seeded demo contacts`}</Txt>
            </Press>
          ) : null}
          <Btn lg label={busy ? 'Importing…' : 'Import contacts'} disabled={busy || !batchText.trim()} onPress={() => { void submitBatchImport(); }} />
        </View>
      ) : (
        <ScrollView style={{ maxHeight: 340, marginTop: 12 }}>
          {contacts.length ? contacts.map((ct, i) => (
            <Press
              key={ct.id}
              onPress={() => onSelect(ct.id)}
              activeBg={c.surface2}
              style={{
                flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 6,
                borderBottomWidth: i < contacts.length - 1 ? 1 : 0, borderBottomColor: c.line,
              }}
            >
              <Avatar hue={ct.hue} initials={ct.initials} size={38} fontSize={13} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Txt s={14} w={700} numberOfLines={1}>{ct.name}</Txt>
                  {ct.vipBypass ? <Icon name="star" size={12} color={c.ai} /> : null}
                </View>
                <Txt s={12} color={c.muted} numberOfLines={1}>
                  {`${CONTACT_CATEGORY_INFO[ct.category ?? 'PERSONAL'].label}${ct.tag ? ` · ${ct.tag}` : ''} · ${ct.phoneDisplay}`}
                </Txt>
              </View>
              <Icon name="chev" size={16} color={c.muted} />
            </Press>
          )) : (
            <View style={{ paddingVertical: 20, alignItems: 'center', gap: 10 }}>
              <Txt s={13} color={c.muted} align="center">No saved contacts yet. Add or import your real contacts.</Txt>
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                <Btn sm icon="book" label="Import from phone" disabled={busy} onPress={() => { void handleDevicePicker(); }} />
                <Btn sm kind="soft" icon="plus" label="Add one" onPress={() => setMode('add')} />
                <Btn sm kind="soft" label="Paste a list" onPress={() => setMode('import')} />
              </View>
            </View>
          )}
        </ScrollView>
      )}
      <CancelBtn onPress={close} />
    </View>
  );
}
