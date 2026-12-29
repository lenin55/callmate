import { useEffect, useRef, useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated from 'react-native-reanimated';
import { useQueryClient } from '@tanstack/react-query';
import {
  assistantNameOf, AVAILABILITY_INFO, AVAILABILITY_MODES, fmtTime, greeting, PLAN_BY_ID,
  type AvailabilityMode, type Contact, type PlanId,
} from '@callmate/shared';
import { Sel } from '@/components/Choice';
import { Icon, Logo, type IconName } from '@/components/Icon';
import { Orb } from '@/components/orb/Orb';
import { Press } from '@/components/Press';
import { Rise } from '@/components/Rise';
import { useWordStream, StreamText } from '@/components/StreamText';
import { Switch } from '@/components/Switch';
import { Txt } from '@/components/Txt';
import { Avatar, Btn, Card, Eq, Group, SecLabel } from '@/components/ui';
import { Pad, TabScreen } from '@/components/layout';
import { CancelBtn, Grab, SheetSub, SheetTitle } from '@/layer/LayerProvider';
import { useLayer } from '@/layer/LayerContext';
import { useNav } from '@/nav/NavContext';
import type { ScreenParams } from '@/nav/types';
import { geminiHeader, gold, hexA, isWeb, radius, useTheme } from '@/theme';
import { familyFor, webStack } from '@/theme/fonts';
import { CSS_EASE, ms, useMotionK } from '@/theme/motion';
import { errorText } from '@/lib/api/client';
import {
  createTask, invalidateContacts, useActionHub, useBusinessProfile, useCallbacks, useContacts,
  useHome, useMe, usePlaybooks, useSettingsPatch,
} from '@/lib/api/queries';
import { useMicPermission } from '@/lib/micPermission';
import { isMicSupported, startMicCapture, type MicSession } from '@/lib/voice';
import { CallbackCardRow, useCallbackActions } from '@/features/callbacks/CallbackSheets';
import { HomeRow } from '@/features/calls/CallRow';
import { useConfirmCall } from '@/features/newcall/ConfirmSheet';
import { ContactsSheet } from '@/features/you/YouScreen';
import { DICTATION, PRESETS, presetGoal } from './presets';
import { useCountUp } from './useCountUp';

const AVAILABILITY_ICON: Record<AvailabilityMode, IconName> = {
  AVAILABLE: 'check',
  IN_MEETING: 'cal',
  DRIVING: 'globe',
  DEEP_WORK: 'bolt',
  WITH_CLIENT: 'user',
  AFTER_HOURS: 'moon',
};

function playbookIconFor(category: string, slug: string): IconName {
  const key = `${category} ${slug}`.toLowerCase();
  if (key.includes('pay') || key.includes('finance') || key.includes('invoice')) return 'sparkle';
  if (key.includes('appoint') || key.includes('resched') || key.includes('schedule')) return 'cal';
  if (key.includes('vendor') || key.includes('stock') || key.includes('quote')) return 'box';
  if (key.includes('deliver') || key.includes('order')) return 'clock';
  return 'phone';
}

export function HomeScreen({ params }: { params: ScreenParams }) {
  const { c, shadow } = useTheme();
  const nav = useNav();
  const layer = useLayer();
  const qc = useQueryClient();
  const me = useMe();
  const home = useHome();
  const contacts = useContacts('');
  const callbacks = useCallbacks();
  const playbooks = usePlaybooks();
  const actionHub = useActionHub();
  const brief = useBusinessProfile();
  const patch = useSettingsPatch();
  const confirmCall = useConfirmCall();
  const cbActions = useCallbackActions();
  const s = me.data?.settings;
  const asst = assistantNameOf(s);
  const user = me.data?.user.displayName ?? '';
  const [dictating, setDictating] = useState(false);
  const [liveSpeech, setLiveSpeech] = useState<string | null>(null);
  const micRef = useRef<MicSession | null>(null);
  const micTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const micPerm = useMicPermission();

  useEffect(() => () => {
    clearTimeout(micTimer.current);
    micRef.current?.cancel();
  }, []);

  useEffect(() => {
    const t: ReturnType<typeof setTimeout>[] = [];
    if (params.fresh) t.push(setTimeout(() => layer.toast('Summary saved to Calls', 'sparkle'), 500));
    if (params.toast) t.push(setTimeout(() => layer.toast(params.toast!, (params.toastIcon as never) ?? 'check'), 400));
    if (params.dictate) t.push(setTimeout(() => setDictating(true), 450));
    return () => t.forEach(clearTimeout);
  }, [params, layer]);

  const byName = (name: string) => contacts.data?.items.find(x => x.name === name);

  const tryPreset = async (contact: Contact, goal: string) => {
    try {
      confirmCall(await createTask({ contactId: contact.id, goal, language: 'auto', listenLive: s?.listenLive, handover: s?.handover }));
    } catch (e) { layer.toast(errorText(e), 'alert'); }
  };

  const finishRealDictation = async () => {
    clearTimeout(micTimer.current);
    const session = micRef.current;
    micRef.current = null;
    if (!session) return;
    try {
      const res = await session.stopAndTranscribe();
      if (res.transcript) {
        setLiveSpeech(res.transcript);
        setTimeout(() => {
          setDictating(false);
          setLiveSpeech(null);
          nav.go('newcall', { goal: res.transcript, dictated: true }, { t: 'up' });
        }, 700);
        return;
      }
    } catch {
      // Fall back to demo dictation if STT fails
    }
    setDictating(false);
    setLiveSpeech(null);
    layer.toast('Didn’t catch that — try again or type your request', 'mic');
  };

  const handleMicPress = async () => {
    if (dictating && micRef.current) {
      await finishRealDictation();
      return;
    }
    if (dictating) return;
    if (isMicSupported()) {
      let denied = false;
      const session = await startMicCapture({
        confirmPermission: micPerm.confirmPermission,
        onPermissionDenied: () => { denied = true; micPerm.onPermissionDenied(); },
      });
      if (session) {
        setDictating(true);
        setLiveSpeech(null);
        micRef.current = session;
        micTimer.current = setTimeout(() => { void finishRealDictation(); }, 5000);
        return;
      }
      if (denied) return;
    }
    if (!__DEV__) {
      nav.go('newcall', {}, { t: 'up' });
      return;
    }
    // Local dev fallback when mic isn't available in simulator/test
    setDictating(true);
    setLiveSpeech(null);
  };

  const onDictated = () => {
    if (micRef.current || liveSpeech) return;
    setTimeout(() => {
      const ct = byName(DICTATION.contact);
      const preset = PRESETS.find(p => p.contact === DICTATION.contact)!;
      nav.go('newcall', { contactId: ct?.id ?? null, goal: presetGoal(preset.goal, user), dictated: true }, { t: 'up' });
    }, 600);
  };

  const activeAvailability = s?.availabilityMode ?? 'AVAILABLE';
  const selectAvailability = (mode: AvailabilityMode) => {
    const info = AVAILABILITY_INFO[mode];
    const until = info.defaultMinutes ? new Date(Date.now() + info.defaultMinutes * 60_000).toISOString() : null;
    patch.mutate(
      { availabilityMode: mode, availabilityUntil: until, ...(mode === 'AVAILABLE' ? { availabilityNote: null } : {}) },
      {
        onSuccess: () => layer.toast(mode === 'AVAILABLE' ? 'Status: Available' : `Status: ${info.label}`, 'clock'),
        onError: e => layer.toast(errorText(e), 'alert'),
      },
    );
  };

  const openAvailabilitySheet = () => {
    layer.openSheet(close => (
      <AvailabilityDetailSheet
        assistant={asst}
        mode={activeAvailability}
        until={s?.availabilityUntil ?? null}
        note={s?.availabilityNote ?? ''}
        onSave={(mode, until, note) => {
          patch.mutate(
            { availabilityMode: mode, availabilityUntil: until, availabilityNote: note || null },
            {
              onSuccess: () => { close(); layer.toast(`Status: ${AVAILABILITY_INFO[mode].label}`, 'clock'); },
              onError: e => layer.toast(errorText(e), 'alert'),
            },
          );
        }}
        close={close}
      />
    ));
  };

  const actionableCallbacks = (callbacks.data?.items ?? []).filter(cb =>
    cb.status === 'SUGGESTED' || cb.status === 'SCHEDULED' || cb.status === 'MISSED',
  );
  const hubCounts = actionHub.data?.counts;
  const hubTotal = (hubCounts?.callbacksDue ?? 0) + (hubCounts?.callbacksSuggested ?? 0) + (hubCounts?.openFollowUps ?? 0) + (hubCounts?.pendingMemories ?? 0);
  const activeBriefItems = (brief.data?.items ?? []).filter(i => i.active).length;

  const openContactsManager = () => {
    layer.openSheet(close => (
      <ContactsSheet
        contacts={contacts.data?.items ?? []}
        close={close}
        onSelect={id => { close(); nav.go('contact', { contactId: id }); }}
        onCreated={id => {
          invalidateContacts(qc);
          close();
          nav.go('contact', { contactId: id });
        }}
        onChanged={() => invalidateContacts(qc)}
      />
    ));
  };

  const presetChips = PRESETS.flatMap(p => {
    const ct = byName(p.contact);
    return ct ? [{ contact: ct, label: p.chip, goal: presetGoal(p.goal, user) }] : [];
  });
  const presetContactIds = new Set(presetChips.map(ch => ch.contact.id));
  const realContactChips = (contacts.data?.items ?? [])
    .filter(ct => !presetContactIds.has(ct.id))
    .slice(0, 6)
    .map(ct => {
      const first = ct.name.split(' ')[0];
      const goal = ct.category === 'CLIENT'
        ? `Check in with ${ct.name} on our pending update and confirm the next suitable time.`
        : ct.category === 'VENDOR'
          ? `Check availability, pricing, and delivery timeline with ${ct.name}.`
          : `Call ${ct.name} on behalf of ${user || 'me'} and share a quick update.`;
      return { contact: ct, label: `Call ${first}`, goal };
    });
  const composerChips = [...presetChips, ...realContactChips];

  return (
    <TabScreen
      header={
        <View>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
              <Logo size={32} variant="outline" />
              <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
                <Txt f="display" w={600} s={20} lh={1.25} ls={0.01} color={geminiHeader.ink}>Call</Txt>
                <Txt f="display" w={500} s={20} lh={1.25} ls={0.01} color={geminiHeader.wordmarkAi} style={{ fontStyle: 'italic' }}>mate</Txt>
              </View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <HomeGoldUpgradePill
                planId={me.data?.plan?.planId ?? 'starter'}
                remainingMinutes={me.data?.plan?.remainingMinutes ?? 15}
                onPress={() => nav.go('upgrade', {}, { t: 'up' })}
              />
              <Press
                accessibilityLabel="Your profile"
                scaleTo={0.94}
                onPress={() => nav.go('you', {}, { t: 'fade' })}
                style={{
                  width: 40, height: 40, borderRadius: 20,
                  backgroundColor: geminiHeader.glass,
                  borderWidth: 1, borderColor: geminiHeader.glassBorder,
                  alignItems: 'center', justifyContent: 'center',
                }}
              >
                <Txt f="display" w={600} s={16} lh={1.2} color={geminiHeader.ink}>{me.data?.user.initials ?? ''}</Txt>
                <View style={{ position: 'absolute', right: 0, top: 0, width: 11, height: 11, borderRadius: 6, backgroundColor: c.ai, borderWidth: 2, borderColor: geminiHeader.dotRing }} />
              </Press>
            </View>
          </View>
          <View style={{ marginTop: 12 }}>
            <Txt s={13} color={geminiHeader.muted}>{greeting()}</Txt>
            <Txt f="display" w={600} s={26} lh={1.15} ls={-0.02} color={geminiHeader.ink} accessibilityRole="header">{user}</Txt>
          </View>
        </View>
      }
    >
      <Pad>
        <StatusCard
          on={s?.screeningEnabled ?? true}
          asst={asst}
          onToggle={on => {
            patch.mutate({ screeningEnabled: on }, { onError: e => layer.toast(errorText(e), 'alert') });
            layer.toast(on ? 'Screening is on' : 'Screening paused', on ? 'shield' : 'phone');
          }}
        />

        {/* 1-Tap Availability Status Pills */}
        <Rise i={1}>
          <View style={{ marginTop: 12 }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}>
              {AVAILABILITY_MODES.map(mode => {
                const info = AVAILABILITY_INFO[mode];
                const on = activeAvailability === mode;
                const isAvail = mode === 'AVAILABLE';
                const accent = isAvail ? c.them : c.ai;
                const accentSoft = isAvail ? c.themSoft : c.aiSoft;
                const accentText = isAvail ? c.themText : c.aiText;
                return (
                  <Press
                    key={mode}
                    testID={`avail-${mode}`}
                    onPress={() => selectAvailability(mode)}
                    scaleTo={0.96}
                    style={{
                      height: 36, paddingLeft: 8, paddingRight: 13, borderRadius: 999,
                      backgroundColor: on ? accentSoft : c.surface,
                      borderWidth: 1, borderColor: on ? accent : c.line,
                      flexDirection: 'row', alignItems: 'center', gap: 7,
                    }}
                  >
                    <View style={{
                      width: 22, height: 22, borderRadius: 11,
                      backgroundColor: on ? hexA(accent, 0.2) : c.surface2,
                      alignItems: 'center', justifyContent: 'center',
                    }}>
                      <Icon name={AVAILABILITY_ICON[mode]} size={12} color={on ? accentText : c.muted} />
                    </View>
                    <Txt s={12} w={on ? 700 : 500} color={on ? accentText : c.ink}>
                      {info.shortLabel}
                    </Txt>
                  </Press>
                );
              })}
              <Press
                testID="avail-note-btn"
                onPress={openAvailabilitySheet}
                style={{
                  height: 36, paddingHorizontal: 12, borderRadius: 999,
                  backgroundColor: c.surface, borderWidth: 1, borderColor: c.line,
                  flexDirection: 'row', alignItems: 'center', gap: 6,
                }}
              >
                <Icon name="clock" size={13} color={c.brandText} />
                <Txt s={12} w={600} color={c.ink}>
                  {s?.availabilityUntil ? `Until ${fmtTime(s.availabilityUntil)}` : 'Timer / Note'}
                </Txt>
              </Press>
            </ScrollView>
            {s?.availabilityNote ? (
              <Press
                onPress={openAvailabilitySheet}
                style={{
                  marginTop: 8, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6,
                  paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, backgroundColor: c.aiSoft,
                }}
              >
                <Icon name="edit" size={12} color={c.aiText} />
                <Txt s={12} w={500} color={c.aiText} numberOfLines={1}>
                  {`Note: ${s.availabilityNote}`}
                </Txt>
              </Press>
            ) : null}
          </View>
        </Rise>

        <Composer
          asst={asst}
          dictating={dictating}
          liveSpeech={liveSpeech}
          usingRealMic={!!micRef.current}
          onDictate={() => { void handleMicPress(); }}
          onDictated={onDictated}
          onOpen={() => nav.go('newcall', {}, { t: 'up' })}
          chips={composerChips}
          onChip={(ct, goal) => tryPreset(ct, goal)}
        />

        <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
          <Stat
            i={2}
            icon="shield"
            softBg={c.brandSoft}
            iconColor={c.brandText}
            value={home.data?.stats.screenedToday}
            label="Calls screened today"
            onPress={() => nav.go('calls', {}, { t: 'fade' })}
          />
          <Stat
            i={3}
            icon="ban"
            softBg={c.dangerSoft}
            iconColor={c.danger}
            value={home.data?.stats.spamBlockedToday}
            label="Spam blocked"
            onPress={() => nav.go('blocked', {}, { t: 'fade' })}
          />
          <Stat
            i={4}
            icon="out"
            softBg={c.aiSoft}
            iconColor={c.aiText}
            value={home.data?.stats.madeToday}
            label="Calls made for you"
            onPress={() => nav.go('calls', {}, { t: 'fade' })}
          />
        </View>

        {/* Action Hub & Business Brief Shortcuts */}
        <Rise i={5}>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
            <Press
              testID="home-action-hub"
              onPress={() => nav.go('actionhub')}
              scaleTo={0.98}
              style={{
                flex: 1, borderRadius: 22, backgroundColor: c.surface, padding: 15, gap: 6,
                borderWidth: 1, borderColor: c.line, boxShadow: shadow,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: c.aiSoft, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="bolt" size={18} color={c.aiText} />
                </View>
                <View style={{
                  paddingHorizontal: 8, height: 22, borderRadius: 999,
                  backgroundColor: hubTotal > 0 ? c.aiSoft : c.surface2, justifyContent: 'center',
                }}>
                  <Txt f="mono" s={11} w={700} color={hubTotal > 0 ? c.aiText : c.muted}>
                    {hubTotal > 0 ? String(hubTotal) : '0'}
                  </Txt>
                </View>
              </View>
              <View style={{ marginTop: 2 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                  <Txt f="display" w={600} s={15} numberOfLines={1}>Action Hub</Txt>
                  <Icon name="chev" size={14} color={c.muted} />
                </View>
                <Txt s={12} color={c.muted} style={{ marginTop: 2 }} numberOfLines={1}>
                  {`${actionableCallbacks.length} callbacks · ${hubCounts?.openFollowUps ?? 0} follow-ups`}
                </Txt>
              </View>
            </Press>

            <Press
              testID="home-business-feed"
              onPress={() => nav.go('business')}
              scaleTo={0.98}
              style={{
                flex: 1, borderRadius: 22, backgroundColor: c.surface, padding: 15, gap: 6,
                borderWidth: 1, borderColor: c.line, boxShadow: shadow,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: c.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="briefcase" size={18} color={c.brandText} />
                </View>
                <View style={{
                  paddingHorizontal: 8, height: 22, borderRadius: 999,
                  backgroundColor: brief.data?.profile?.enabled ? c.themSoft : c.surface2,
                  flexDirection: 'row', alignItems: 'center', gap: 4,
                }}>
                  <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: brief.data?.profile?.enabled ? c.them : c.muted }} />
                  <Txt s={10} w={700} color={brief.data?.profile?.enabled ? c.themText : c.muted}>
                    {brief.data?.profile?.enabled ? 'Live' : 'Setup'}
                  </Txt>
                </View>
              </View>
              <View style={{ marginTop: 2 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                  <Txt f="display" w={600} s={15} numberOfLines={1} style={{ flex: 1 }}>
                    {brief.data?.profile?.businessName || 'Business Feed'}
                  </Txt>
                  <Icon name="chev" size={14} color={c.muted} />
                </View>
                <Txt s={12} color={c.muted} style={{ marginTop: 2 }} numberOfLines={1}>
                  {brief.data?.profile ? `${activeBriefItems} active brief items` : '1-tap Callmate Brief'}
                </Txt>
              </View>
            </Press>
          </View>
        </Rise>

        {/* Quick Playbooks */}
        {(playbooks.data?.items.length ?? 0) > 0 ? (
          <>
            <SecLabel label="Quick playbooks" action="Action Hub" onAction={() => nav.go('actionhub')} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}>
              {playbooks.data!.items.map(pb => {
                const pbIcon = playbookIconFor(pb.category, pb.slug);
                return (
                  <Press
                    key={pb.id}
                    testID={`playbook-${pb.slug}`}
                    onPress={() => nav.go('newcall', {
                      goal: pb.goalTemplate,
                      playbookId: pb.id,
                      playbookTitle: pb.title,
                      suggestedCategory: pb.suggestedCategory,
                    }, { t: 'up' })}
                    scaleTo={0.97}
                    style={{
                      width: 212, borderRadius: 20, backgroundColor: c.surface, padding: 14, gap: 8,
                      borderWidth: 1, borderColor: c.line, boxShadow: shadow, justifyContent: 'space-between',
                    }}
                  >
                    <View style={{ gap: 8 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                          <View style={{ width: 30, height: 30, borderRadius: 10, backgroundColor: c.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
                            <Icon name={pbIcon} size={15} color={c.brandText} />
                          </View>
                          <Txt s={11} w={700} upper color={c.brandText}>{pb.category}</Txt>
                        </View>
                        {pb.badge ? (
                          <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: c.aiSoft }}>
                            <Txt s={10} w={600} color={c.aiText}>{pb.badge}</Txt>
                          </View>
                        ) : null}
                      </View>
                      <Txt f="display" w={600} s={15} numberOfLines={1}>{pb.title}</Txt>
                      <Txt s={12} lh={1.38} color={c.muted} numberOfLines={2}>{pb.description}</Txt>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingTop: 2 }}>
                      <Txt s={12} w={600} color={c.brandText}>Use template</Txt>
                      <Icon name="chev" size={13} color={c.brandText} />
                    </View>
                  </Press>
                );
              })}
            </ScrollView>
          </>
        ) : null}

        {/* Smart Callbacks Section */}
        <SecLabel label="Callbacks" action="+ Schedule" onAction={() => cbActions.openSchedule()} />
        <Group style={{ borderWidth: 1, borderColor: c.line }}>
          {actionableCallbacks.length ? actionableCallbacks.slice(0, 3).map((cb, idx, arr) => (
            <CallbackCardRow
              key={cb.id}
              cb={cb}
              onTrigger={cbActions.openTriggerConfirm}
              onConfirmRemind={cbActions.quickConfirmRemind}
              onPreconfirm={cbActions.openPreconfirm}
              onReschedule={cbActions.openReschedule}
              onCancel={cbActions.quickCancel}
              last={idx === arr.length - 1}
            />
          )) : (
            <View style={{ padding: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: c.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="cal" size={17} color={c.brandText} />
              </View>
              <Txt s={13} color={c.muted} style={{ flex: 1 }}>No callbacks queued right now.</Txt>
              <Btn sm kind="soft" icon="plus" label="Schedule" onPress={() => cbActions.openSchedule()} />
            </View>
          )}
        </Group>

        {/* Key Contacts & Memories */}
        <SecLabel label="Contacts & memory" action="+ Add / Import" onAction={openContactsManager} />
        {(contacts.data?.items.length ?? 0) > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}>
            {contacts.data!.items.slice(0, 12).map(ct => (
              <Press
                key={ct.id}
                testID={`home-contact-${ct.id}`}
                onPress={() => nav.go('contact', { contactId: ct.id })}
                scaleTo={0.96}
                style={{
                  width: 102, borderRadius: 20, backgroundColor: c.surface,
                  paddingVertical: 12, paddingHorizontal: 10, alignItems: 'center', gap: 6,
                  borderWidth: 1, borderColor: c.line, boxShadow: shadow,
                }}
              >
                <View>
                  <Avatar hue={ct.hue} initials={ct.initials} size={42} fontSize={14} />
                  {(ct.pendingMemoryCount ?? 0) > 0 ? (
                    <View style={{ position: 'absolute', right: -3, top: -2, width: 16, height: 16, borderRadius: 8, backgroundColor: c.ai, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: c.surface }}>
                      <Txt s={9} w={700} color={c.bg}>{String(ct.pendingMemoryCount)}</Txt>
                    </View>
                  ) : ct.vipBypass ? (
                    <View style={{ position: 'absolute', right: -3, bottom: -2, width: 16, height: 16, borderRadius: 8, backgroundColor: c.aiSoft, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: c.surface }}>
                      <Icon name="star" size={10} color={c.aiText} />
                    </View>
                  ) : null}
                </View>
                <Txt s={13} w={600} numberOfLines={1}>{ct.name.split(' ')[0]}</Txt>
                <View style={{
                  paddingHorizontal: 8, height: 20, borderRadius: 999,
                  backgroundColor: ct.vipBypass ? c.aiSoft : c.surface2, justifyContent: 'center',
                }}>
                  <Txt s={10} w={600} color={ct.vipBypass ? c.aiText : c.muted} numberOfLines={1}>
                    {ct.vipBypass ? 'VIP' : ct.category.toLowerCase()}
                  </Txt>
                </View>
              </Press>
            ))}
          </ScrollView>
        ) : (
          <Group style={{ borderWidth: 1, borderColor: c.line }}>
            <View style={{ padding: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: c.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="book" size={17} color={c.brandText} />
              </View>
              <Txt s={13} color={c.muted} style={{ flex: 1 }}>Add or import your real contacts for 1-tap calling & VIP bypass.</Txt>
              <Btn sm kind="soft" icon="plus" label="Add" onPress={openContactsManager} />
            </View>
          </Group>
        )}

        <SecLabel label="Today" action="See all" onAction={() => nav.go('calls', {}, { t: 'fade' })} />
        <Group style={{ borderWidth: 1, borderColor: c.line }}>
          {(home.data?.today ?? []).slice(0, 4).map((call, i, arr) => (
            <HomeRow
              key={call.id}
              call={call}
              i={i + 4}
              fresh={params.fresh === call.id}
              last={i === arr.length - 1}
              asst={asst}
              onOpen={() => nav.go('detail', { id: call.id })}
            />
          ))}
          {home.data && !home.data.today.length ? (
            <View style={{ paddingVertical: 28, paddingHorizontal: 16 }}><Txt align="center" color={c.muted}>No calls yet today.</Txt></View>
          ) : null}
        </Group>
      </Pad>
    </TabScreen>
  );
}

function AvailabilityDetailSheet({ assistant, mode: initMode, until: initUntil, note: initNote, onSave, close }: {
  assistant: string; mode: AvailabilityMode; until: string | null; note: string;
  onSave: (mode: AvailabilityMode, until: string | null, note: string) => void;
  close: () => void;
}) {
  const { c } = useTheme();
  const [mode, setMode] = useState<AvailabilityMode>(initMode);
  const [mins, setMins] = useState<number | null>(initUntil ? 60 : AVAILABILITY_INFO[initMode].defaultMinutes);
  const [note, setNote] = useState(initNote);

  const save = () => {
    const until = mode === 'AVAILABLE' || !mins ? null : new Date(Date.now() + mins * 60_000).toISOString();
    onSave(mode, until, note.trim());
  };

  return (
    <View>
      <Grab />
      <SheetTitle>Availability mode</SheetTitle>
      <SheetSub>{`${assistant} tells callers your status and offers callback slots (VIPs ring through).`}</SheetSub>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
        {AVAILABILITY_MODES.map(m => (
          <Sel key={m} label={AVAILABILITY_INFO[m].label} on={mode === m} onPress={() => setMode(m)} />
        ))}
      </View>
      {mode !== 'AVAILABLE' ? (
        <>
          <Txt s={12} w={600} ls={0.08} upper color={c.muted} style={{ marginTop: 16, marginBottom: 8 }}>Duration</Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {[[30, '30 min'], [60, '1 hour'], [120, '2 hours'], [0, 'Until cleared']].map(([val, lbl]) => (
              <Sel key={String(val)} label={String(lbl)} on={(mins ?? 0) === val} onPress={() => setMins(Number(val) || null)} />
            ))}
          </View>
          <Txt s={12} w={600} ls={0.08} upper color={c.muted} style={{ marginTop: 14, marginBottom: 6 }}>Caller note (optional)</Txt>
          <TextInput
            value={note}
            onChangeText={setNote}
            maxLength={160}
            placeholder="e.g. Back at 4 PM · WhatsApp for urgent items"
            placeholderTextColor={c.muted}
            style={{
              height: 44, borderRadius: radius.btn, borderWidth: 1.5, borderColor: c.line, backgroundColor: c.surface,
              paddingHorizontal: 12, color: c.ink, fontSize: 14,
              fontFamily: isWeb ? webStack('body', 400) : familyFor('body', 400),
            } as object}
          />
        </>
      ) : null}
      <View style={{ marginTop: 18 }}>
        <Btn lg label="Save status" onPress={save} />
      </View>
      <CancelBtn onPress={close} />
    </View>
  );
}

function StatusCard({ on, asst, onToggle }: { on: boolean; asst: string; onToggle: (on: boolean) => void }) {
  const { c } = useTheme();
  const K = useMotionK();
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => {
    if (!on) return;
    let off: ReturnType<typeof setTimeout>;
    const id = setInterval(() => { setSpeaking(true); off = setTimeout(() => setSpeaking(false), 900); }, 3200);
    return () => { clearInterval(id); clearTimeout(off); setSpeaking(false); };
  }, [on]);
  const fg = on ? c.brandInk : c.ink;
  return (
    <Rise i={0}>
      <Animated.View testID="status-card" style={{
        marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 24,
        paddingVertical: 12, paddingRight: 16, paddingLeft: 10, overflow: 'hidden',
        backgroundColor: on ? c.brand : c.surface2,
        transitionProperty: 'backgroundColor', transitionDuration: ms(400 * K), transitionTimingFunction: CSS_EASE,
      }}>
        <Orb size={64} mode={on ? 'ai' : 'idle'} target={on ? 0.14 : 0.05} speaking={speaking} />
        <View style={{ flex: 1 }}>
          <Txt f="display" w={600} s={16} lh={1.25} color={fg}>{on ? `${asst} is screening calls` : 'Screening is paused'}</Txt>
          <Txt s={13} lh={1.35} color={fg} style={{ opacity: 0.82, marginTop: 2 }}>
            {on ? `Unknown callers reach ${asst} first. Contacts ring you.` : 'All calls ring your phone as usual.'}
          </Txt>
        </View>
        <Switch testID="screening-switch" label="Call screening" value={on} onChange={onToggle}
          onColor={c.ai} offColor={on ? hexA(c.brandInk, 0.28) : c.line} />
      </Animated.View>
    </Rise>
  );
}

function Composer({ asst, dictating, liveSpeech, usingRealMic, onDictate, onDictated, onOpen, chips, onChip }: {
  asst: string; dictating: boolean; liveSpeech?: string | null; usingRealMic?: boolean; onDictate: () => void; onDictated: () => void; onOpen: () => void;
  chips: { contact: Contact; label: string; goal: string }[]; onChip: (c: Contact, goal: string) => void;
}) {
  const { c, shadow } = useTheme();
  const K = useMotionK();
  const [listening, setListening] = useState(false);
  useEffect(() => {
    if (!dictating || usingRealMic || liveSpeech) {
      setListening(false);
      return;
    }
    const t = setTimeout(() => setListening(true), 700);
    return () => clearTimeout(t);
  }, [dictating, usingRealMic, liveSpeech]);
  const heard = useWordStream(DICTATION.heard, listening, onDictated);
  return (
    <Rise i={1}>
      <Card r={24} style={{ marginTop: 14, padding: 16, overflow: 'hidden', borderWidth: 1, borderColor: c.line, boxShadow: shadow }}>
        <View style={{ flexDirection: 'row', gap: 9, alignItems: 'center' }}>
          <View style={{ width: 28, height: 28, borderRadius: 9, backgroundColor: c.aiSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="sparkle" size={15} color={c.aiText} />
          </View>
          <Txt f="display" w={600} s={15}>{`Ask ${asst} to make a call`}</Txt>
        </View>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
          <Press
            testID="composer-field"
            onPress={onOpen}
            style={{
              flex: 1, minWidth: 0, height: 50, borderRadius: 16, backgroundColor: c.surface2,
              paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 9,
            }}
          >
            <Icon name="phone" size={16} color={c.muted} />
            <Txt s={14} color={c.muted} numberOfLines={1} style={{ flex: 1 }}>Who should I call, and what for?</Txt>
          </Press>
          <Press accessibilityLabel="Dictate a call request" scaleTo={0.94} onPress={onDictate}>
            <Animated.View style={{
              width: 50, height: 50, borderRadius: 16, alignItems: 'center', justifyContent: 'center',
              backgroundColor: dictating ? c.ai : c.ink,
              transitionProperty: 'backgroundColor', transitionDuration: ms(300 * K),
            }}>
              <Icon name="mic" color={c.bg} />
            </Animated.View>
          </Press>
        </View>
        {dictating && (
          <Animated.View style={{
            marginTop: 12, borderRadius: 16, backgroundColor: c.aiSoft, padding: 14, flexDirection: 'row', gap: 12, alignItems: 'flex-start',
            animationName: { from: { opacity: 0, transform: [{ translateY: -6 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } },
            animationDuration: ms(300 * K), animationTimingFunction: CSS_EASE,
          }}>
            <Eq color={c.aiText} />
            <View style={{ flex: 1, minHeight: 22 }}>
              {liveSpeech
                ? <Txt s={15} lh={1.45}>{liveSpeech}</Txt>
                : heard.parts.length
                  ? <StreamText parts={heard.parts} txt={{ s: 15, lh: 1.45 }} />
                  : <Txt s={15} lh={1.45} color={c.muted}>{usingRealMic ? 'Listening… tap mic to finish' : 'Listening…'}</Txt>}
            </View>
          </Animated.View>
        )}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 12, marginHorizontal: -16 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}>
          {chips.map(ch => (
            <Press key={ch.label} scaleTo={0.96} onPress={() => onChip(ch.contact, ch.goal)} testID={`chip-${ch.label}`}
              style={{ height: 38, paddingLeft: 6, paddingRight: 14, borderRadius: 999, borderWidth: 1, borderColor: c.line, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Avatar hue={ch.contact.hue} initials={ch.contact.initials} size={28} fontSize={11} />
              <Txt s={14} w={500} lh={1.3}>{ch.label}</Txt>
            </Press>
          ))}
        </ScrollView>
      </Card>
    </Rise>
  );
}

function HomeGoldUpgradePill({ planId, remainingMinutes, onPress }: {
  planId: PlanId;
  remainingMinutes: number;
  onPress: () => void;
}) {
  const def = PLAN_BY_ID[planId] ?? PLAN_BY_ID.starter;
  const isStarter = planId === 'starter';
  return (
    <Press
      testID="home-upgrade-btn"
      accessibilityLabel={isStarter ? 'Upgrade to Callmate Gold' : `${def.name} plan · ${remainingMinutes} minutes remaining`}
      scaleTo={0.94}
      onPress={onPress}
      style={{
        height: 34,
        borderRadius: 999,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: gold.border,
      }}
    >
      <LinearGradient
        colors={isStarter ? [...gold.buttonGradient] : ['#231907', '#161106']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{
          flex: 1,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 5,
          paddingHorizontal: 11,
        }}
      >
        <Icon name="crown" size={13} color={isStarter ? gold.inkOnGold : gold.light} />
        <Txt f="display" w={700} s={12} color={isStarter ? gold.inkOnGold : gold.champagne}>
          {isStarter ? 'Upgrade' : def.name}
        </Txt>
        <View style={{
          paddingHorizontal: 6,
          paddingVertical: 1,
          borderRadius: 999,
          backgroundColor: isStarter ? hexA(gold.inkOnGold, 0.14) : gold.softDark,
        }}>
          <Txt f="mono" s={10} w={600} tabular color={isStarter ? gold.inkOnGold : gold.light}>
            {`${Math.round(remainingMinutes)}m`}
          </Txt>
        </View>
      </LinearGradient>
    </Press>
  );
}

function Stat({ i, icon, softBg, iconColor, value, label, onPress }: {
  i: number; icon: IconName; softBg: string; iconColor: string; value?: number; label: string; onPress: () => void;
}) {
  const { c, shadow } = useTheme();
  const shown = useCountUp(value);
  const ref = useRef(null);
  return (
    <Rise i={i} style={{ flex: 1 }}>
      <Press
        ref={ref}
        onPress={onPress}
        scaleTo={0.97}
        style={{
          backgroundColor: c.surface, borderRadius: 20, padding: 13, gap: 4,
          borderWidth: 1, borderColor: c.line, boxShadow: shadow, flex: 1,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
          <View style={{ width: 28, height: 28, borderRadius: 9, backgroundColor: softBg, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={icon} size={14} color={iconColor} />
          </View>
          <Icon name="chev" size={13} color={c.muted} />
        </View>
        <Txt f="display" w={600} s={24} lh={1.1} tabular>{value == null ? '–' : String(shown)}</Txt>
        <Txt s={12} lh={1.25} color={c.muted}>{label}</Txt>
      </Press>
    </Rise>
  );
}
