import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import {
  FEED_ITEM_TYPES, FEED_ITEM_TYPE_INFO, type FeedItem, type FeedItemType,
} from '@callmate/shared';
import { Sel } from '@/components/Choice';
import { Icon } from '@/components/Icon';
import { Press } from '@/components/Press';
import { Rise } from '@/components/Rise';
import { Switch } from '@/components/Switch';
import { Txt } from '@/components/Txt';
import { Btn, Card, Dots, Group, LockLine, Pill, SecLabel } from '@/components/ui';
import { Pad, ScreenScroll, SubHead } from '@/components/layout';
import { CancelBtn, Grab, SheetSub, SheetTitle } from '@/layer/LayerProvider';
import { useLayer } from '@/layer/LayerContext';
import { isWeb, radius, useTheme } from '@/theme';
import { familyFor, webStack } from '@/theme/fonts';
import { errorText } from '@/lib/api/client';
import {
  createFeedItem, deleteFeedItem, generateBusinessDraft, patchFeedItem, qk,
  upsertBusinessProfile, useBusinessProfile,
} from '@/lib/api/queries';

const CATEGORY_CHIPS = ['Design Studio', 'Dental Clinic', 'Home Bakery', 'CA & Tax Advisory', 'Coaching', 'Boutique'];

export function BusinessFeedScreen() {
  const { c } = useTheme();
  const layer = useLayer();
  const qc = useQueryClient();
  const brief = useBusinessProfile();
  const [busy, setBusy] = useState(false);

  const profile = brief.data?.profile ?? null;
  const items = brief.data?.items ?? [];

  const reload = () => qc.invalidateQueries({ queryKey: qk.businessProfile });

  const toggleEnabled = async (enabled: boolean) => {
    if (!profile) return;
    setBusy(true);
    try {
      await upsertBusinessProfile({
        businessName: profile.businessName,
        category: profile.category,
        city: profile.city,
        locationNote: profile.locationNote,
        workingHours: profile.workingHours,
        vibe: profile.vibe,
        targetCustomers: profile.targetCustomers,
        greetingContext: profile.greetingContext,
        enabled,
      });
      reload();
      layer.toast(enabled ? 'Callmate Brief active on incoming calls' : 'Callmate Brief paused', 'briefcase');
    } catch (e) {
      layer.toast(errorText(e), 'alert');
    } finally {
      setBusy(false);
    }
  };

  const openGenerator = () => {
    layer.openSheet(close => (
      <GenerateBriefSheet
        initial={{
          businessName: profile?.businessName ?? '',
          category: profile?.category ?? 'Design Studio',
          city: profile?.city ?? 'Chennai',
          targetCustomers: profile?.targetCustomers ?? 'D2C founders & local families',
          vibe: profile?.vibe ?? 'Warm, founder-friendly & crisp',
        }}
        onSaved={() => {
          reload();
          close();
          layer.toast('Starter Business Brief generated & saved', 'sparkle');
        }}
        close={close}
      />
    ));
  };

  const openProfileEditor = () => {
    layer.openSheet(close => (
      <EditProfileSheet
        profile={profile}
        onSaved={() => {
          reload();
          close();
          layer.toast('Business profile saved', 'check');
        }}
        close={close}
      />
    ));
  };

  const openFeedEditor = (item?: FeedItem) => {
    layer.openSheet(close => (
      <EditFeedItemSheet
        item={item}
        onSaved={() => {
          reload();
          close();
          layer.toast(item ? 'Feed item updated' : 'Feed item added', 'check');
        }}
        onDeleted={() => {
          reload();
          close();
          layer.toast('Feed item removed', 'trash');
        }}
        close={close}
      />
    ));
  };

  if (brief.isPending) {
    return (
      <ScreenScroll>
        <SubHead title="My Business Feed" />
        <Pad>
          <Card r={22} style={{ marginTop: 12, padding: 28, alignItems: 'center', gap: 12 }}>
            <Dots color={c.brand} />
            <Txt s={14} color={c.muted}>Loading your Callmate Brief…</Txt>
          </Card>
        </Pad>
      </ScreenScroll>
    );
  }

  return (
    <ScreenScroll>
      <SubHead title="My Business Feed" />
      <Pad>
        <Rise>
          <Card r={24} style={{ marginTop: 10, padding: 18, gap: 12, backgroundColor: c.aiSoft }}>
            <LockLine label="AI disclosure always stays first (Non-Negotiable #1)" />
            <Txt f="display" w={600} s={18}>Callmate Brief</Txt>
            <Txt s={13} lh={1.45} color={c.muted}>
              Share your hours, services, FAQs, and policies here so your AI assistant answers caller enquiries naturally after introducing itself.
            </Txt>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              <Btn icon="sparkle" label={profile ? 'Regenerate draft' : '1-tap Auto-Generate Draft'} onPress={openGenerator} />
              <Btn kind="soft" icon="edit" label={profile ? 'Edit profile' : 'Create manually'} onPress={openProfileEditor} />
            </View>
          </Card>
        </Rise>

        {profile ? (
          <>
            {profile.moderationStatus !== 'APPROVED' ? (
              <Card r={18} style={{
                marginTop: 12, padding: 14, gap: 4,
                backgroundColor: profile.moderationStatus === 'DISABLED' ? c.dangerSoft : c.aiSoft,
              }}>
                <Txt s={13} w={700} color={profile.moderationStatus === 'DISABLED' ? c.danger : c.aiText}>
                  {profile.moderationStatus === 'DISABLED'
                    ? 'Business Brief disabled by compliance review'
                    : 'Business Brief flagged for review'}
                </Txt>
                {profile.moderationNote ? <Txt s={12} color={c.muted}>{profile.moderationNote}</Txt> : null}
              </Card>
            ) : null}

            <SecLabel label="Active business profile" />
            <Rise i={1}>
              <Card r={22} style={{ padding: 16, gap: 10 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Txt f="display" w={700} s={17} numberOfLines={1}>{profile.businessName}</Txt>
                    <Txt s={13} color={c.muted}>{`${profile.category} · ${profile.city}`}</Txt>
                  </View>
                  <Switch label="Enable Callmate Brief" value={profile.enabled} onChange={v => { void toggleEnabled(v); }} disabled={busy} />
                </View>
                {profile.workingHours ? (
                  <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                    <Icon name="clock" size={14} color={c.muted} />
                    <Txt s={13} color={c.muted}>{profile.workingHours}</Txt>
                  </View>
                ) : null}
                {profile.locationNote ? (
                  <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                    <Icon name="briefcase" size={14} color={c.muted} />
                    <Txt s={13} color={c.muted}>{profile.locationNote}</Txt>
                  </View>
                ) : null}
                {profile.greetingContext ? (
                  <Txt s={13} color={c.ink} style={{ backgroundColor: c.surface2, padding: 10, borderRadius: radius.btn }}>
                    {profile.greetingContext}
                  </Txt>
                ) : null}
              </Card>
            </Rise>

            <SecLabel label={`Knowledge feed (${items.length})`} action="+ Add item" onAction={() => openFeedEditor()} />
            <Group>
              {items.length ? items.map((item, idx) => (
                <View
                  key={item.id}
                  style={{
                    padding: 14, gap: 6,
                    borderBottomWidth: idx < items.length - 1 ? 1 : 0, borderBottomColor: c.line,
                    opacity: item.active ? 1 : 0.55,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                      <Pill label={FEED_ITEM_TYPE_INFO[item.type].label} />
                      <Txt s={15} w={700} numberOfLines={1} style={{ flex: 1 }}>{item.title}</Txt>
                    </View>
                    {item.priceHint ? <Txt f="mono" s={12} w={600} color={c.brandText}>{item.priceHint}</Txt> : null}
                  </View>
                  <Txt s={13} lh={1.45} color={c.muted}>{item.content}</Txt>
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                    <Btn kind="soft" icon="edit" label="Edit" onPress={() => openFeedEditor(item)} />
                    <Btn
                      kind="soft"
                      label={item.active ? 'Pause' : 'Activate'}
                      onPress={async () => {
                        await patchFeedItem(item.id, { active: !item.active });
                        reload();
                      }}
                    />
                  </View>
                </View>
              )) : (
                <View style={{ padding: 24, alignItems: 'center', gap: 10 }}>
                  <Txt s={13} color={c.muted} align="center">No feed items yet. Add services, hours, or FAQs for callers.</Txt>
                  <Btn icon="plus" label="Add first item" onPress={() => openFeedEditor()} />
                </View>
              )}
            </Group>
          </>
        ) : null}
      </Pad>
    </ScreenScroll>
  );
}

function GenerateBriefSheet({ initial, onSaved, close }: {
  initial: { businessName: string; category: string; city: string; targetCustomers: string; vibe: string };
  onSaved: () => void;
  close: () => void;
}) {
  const { c } = useTheme();
  const layer = useLayer();
  const [businessName, setBusinessName] = useState(initial.businessName);
  const [category, setCategory] = useState(initial.category);
  const [city, setCity] = useState(initial.city);
  const [targetCustomers, setTargetCustomers] = useState(initial.targetCustomers);
  const [vibe, setVibe] = useState(initial.vibe);
  const [busy, setBusy] = useState(false);

  const runGenerate = async () => {
    setBusy(true);
    try {
      await generateBusinessDraft({
        ...(businessName.trim() ? { businessName: businessName.trim() } : {}),
        category: category.trim(),
        city: city.trim(),
        targetCustomers: targetCustomers.trim(),
        vibe: vibe.trim(),
        save: true,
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
      <SheetTitle>1-Tap Auto-Generate Brief</SheetTitle>
      <SheetSub>Pick your business type and city to build a ready-to-edit starter profile & feed.</SheetSub>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
        {CATEGORY_CHIPS.map(cat => (
          <Sel key={cat} label={cat} on={category === cat} onPress={() => setCategory(cat)} />
        ))}
      </View>
      <View style={{ gap: 10, marginTop: 14 }}>
        <FieldInput value={businessName} onChangeText={setBusinessName} placeholder="Business name (optional)" />
        <FieldInput value={category} onChangeText={setCategory} placeholder="Business category" />
        <FieldInput value={city} onChangeText={setCity} placeholder="City (e.g. Chennai, Bengaluru, Mumbai)" />
        <FieldInput value={targetCustomers} onChangeText={setTargetCustomers} placeholder="Target customers" />
        <FieldInput value={vibe} onChangeText={setVibe} placeholder="Tone / vibe (e.g. Warm & crisp)" />
      </View>
      <View style={{ marginTop: 18 }}>
        <Btn
          lg
          icon="sparkle"
          label={busy ? 'Generating…' : 'Generate & Save Starter Brief'}
          disabled={busy || category.trim().length < 2 || city.trim().length < 2}
          onPress={() => { void runGenerate(); }}
        />
      </View>
      <Txt s={12} color={c.muted} align="center" style={{ marginTop: 8 }}>
        You can edit or pause any generated item afterwards.
      </Txt>
      <CancelBtn onPress={close} />
    </View>
  );
}

function EditProfileSheet({ profile, onSaved, close }: {
  profile: ReturnType<typeof useBusinessProfile>['data'] extends infer D ? D extends { profile: infer P } ? P : null : null;
  onSaved: () => void;
  close: () => void;
}) {
  const layer = useLayer();
  const [businessName, setBusinessName] = useState(profile?.businessName ?? '');
  const [category, setCategory] = useState(profile?.category ?? '');
  const [city, setCity] = useState(profile?.city ?? '');
  const [workingHours, setWorkingHours] = useState(profile?.workingHours ?? 'Mon–Sat, 10 AM – 7 PM IST');
  const [locationNote, setLocationNote] = useState(profile?.locationNote ?? '');
  const [greetingContext, setGreetingContext] = useState(profile?.greetingContext ?? '');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      await upsertBusinessProfile({
        businessName: businessName.trim(),
        category: category.trim(),
        city: city.trim(),
        workingHours: workingHours.trim() || null,
        locationNote: locationNote.trim() || null,
        greetingContext: greetingContext.trim() || null,
        enabled: profile?.enabled ?? true,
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
      <SheetTitle>{profile ? 'Edit business profile' : 'Create business profile'}</SheetTitle>
      <View style={{ gap: 10, marginTop: 14 }}>
        <FieldInput value={businessName} onChangeText={setBusinessName} placeholder="Business name" />
        <FieldInput value={category} onChangeText={setCategory} placeholder="Category (e.g. Clinic, Consultancy)" />
        <FieldInput value={city} onChangeText={setCity} placeholder="City" />
        <FieldInput value={workingHours} onChangeText={setWorkingHours} placeholder="Working hours" />
        <FieldInput value={locationNote} onChangeText={setLocationNote} placeholder="Location / landmark" />
        <FieldInput value={greetingContext} onChangeText={setGreetingContext} placeholder="Assistant note for callers" multiline />
      </View>
      <View style={{ marginTop: 16 }}>
        <Btn lg label={busy ? 'Saving…' : 'Save profile'} disabled={busy || businessName.trim().length < 2 || category.trim().length < 2 || city.trim().length < 2} onPress={() => { void save(); }} />
      </View>
      <CancelBtn onPress={close} />
    </View>
  );
}

function EditFeedItemSheet({ item, onSaved, onDeleted, close }: {
  item?: FeedItem;
  onSaved: () => void;
  onDeleted: () => void;
  close: () => void;
}) {
  const layer = useLayer();
  const [type, setType] = useState<FeedItemType>(item?.type ?? 'SERVICE');
  const [title, setTitle] = useState(item?.title ?? '');
  const [content, setContent] = useState(item?.content ?? '');
  const [priceHint, setPriceHint] = useState(item?.priceHint ?? '');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      if (item) {
        await patchFeedItem(item.id, { type, title: title.trim(), content: content.trim(), priceHint: priceHint.trim() || null });
      } else {
        await createFeedItem({ type, title: title.trim(), content: content.trim(), priceHint: priceHint.trim() || null, active: true });
      }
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
      <SheetTitle>{item ? 'Edit feed item' : 'Add feed item'}</SheetTitle>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
        {FEED_ITEM_TYPES.map(t => (
          <Sel key={t} label={FEED_ITEM_TYPE_INFO[t].label} on={type === t} onPress={() => setType(t)} />
        ))}
      </View>
      <View style={{ gap: 10, marginTop: 14 }}>
        <FieldInput value={title} onChangeText={setTitle} placeholder="Title (e.g. Brand Sprint)" />
        <FieldInput value={content} onChangeText={setContent} placeholder="Details callers should hear" multiline />
        <FieldInput value={priceHint} onChangeText={setPriceHint} placeholder="Price hint (optional, e.g. ₹1,500)" />
      </View>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
        {item ? (
          <Btn
            kind="danger"
            icon="trash"
            label="Delete"
            disabled={busy}
            style={{ flex: 1 }}
            onPress={async () => {
              setBusy(true);
              try { await deleteFeedItem(item.id); onDeleted(); } finally { setBusy(false); }
            }}
          />
        ) : null}
        <Btn
          icon="check"
          label={busy ? 'Saving…' : 'Save'}
          disabled={busy || title.trim().length < 2 || content.trim().length < 3}
          style={{ flex: 1 }}
          onPress={() => { void save(); }}
        />
      </View>
      <CancelBtn onPress={close} />
    </View>
  );
}

function FieldInput({ value, onChangeText, placeholder, multiline }: {
  value: string; onChangeText: (v: string) => void; placeholder: string; multiline?: boolean;
}) {
  const { c } = useTheme();
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={c.muted}
      multiline={multiline}
      style={{
        minHeight: multiline ? 72 : 44,
        borderRadius: radius.btn,
        borderWidth: 1.5,
        borderColor: c.line,
        backgroundColor: c.surface,
        paddingHorizontal: 12,
        paddingVertical: multiline ? 10 : 0,
        color: c.ink,
        fontSize: 14,
        fontFamily: isWeb ? webStack('body', 400) : familyFor('body', 400),
      } as object}
    />
  );
}
