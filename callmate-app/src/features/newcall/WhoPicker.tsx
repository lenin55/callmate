/** Choosing who to call: people called lately, one short scrolling list of everyone else, or any number typed in. */
import { useMemo, useRef, useState } from 'react';
import { Linking, ScrollView, TextInput, View } from 'react-native';
import { CONTACT_CATEGORY_INFO, formatPhone, hueOf, initialsOf, LANG, PhoneZ, type CallSummary, type Contact, type ContactCategory } from '@callmate/shared';
import { Icon } from '@/components/Icon';
import { Press } from '@/components/Press';
import { Txt } from '@/components/Txt';
import { Avatar, Card } from '@/components/ui';
import { useLayer } from '@/layer/LayerContext';
import { isWeb, useTheme } from '@/theme';
import { familyFor, webStack } from '@/theme/fonts';
import { normalizeIndianPhone, useCalls, useContacts } from '@/lib/api/queries';
import type { DeviceContact } from '@/lib/deviceContacts';
import type { TextInputRef } from '@/lib/refs';
import { matchDeviceContacts, useDeviceContacts } from '@/lib/useDeviceContacts';

const RECENT_MAX = 8;
const ROW_H = 58;
/** Four and a half rows: the half row says there is more to scroll. */
const LIST_H = ROW_H * 4.5;
/** Rows are added as the list is scrolled, so a long address book opens at once. */
const PAGE = 30;

/** Saved contacts the user called, latest first, each once. */
export function recentlyCalled(calls: readonly CallSummary[], saved: readonly Contact[]): Contact[] {
  const byId = new Map(saved.map(ct => [ct.id, ct]));
  const ids = [...calls]
    .filter(call => call.kind === 'out' && call.contactId)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .map(call => call.contactId!);
  return [...new Set(ids)].flatMap(id => byId.get(id) ?? []).slice(0, RECENT_MAX);
}

/** The number typed into the search box, once it is complete enough to dial. */
export function typedNumber(query: string): string | null {
  if (!/^[\d\s+()-]+$/.test(query)) return null;
  const phone = normalizeIndianPhone(query);
  return PhoneZ.safeParse(phone).success ? phone : null;
}

/** "Dr. Meena’s Clinic" → "Dr. Meena’s": a title alone says nothing. */
const shortName = (name: string) => {
  const [first, second] = name.split(' ');
  return first.endsWith('.') && second ? `${first} ${second}` : first;
};

type Row = { key: string; testID: string; name: string; sub: string; hue: number; initials: string; on: boolean; go: () => void };

export function WhoPicker({ contactId, devicePhone, suggestedCategory, onPick, onPickPhone, onDone }: {
  contactId: string | null;
  /** Number of the person picked from the phone or typed in. */
  devicePhone?: string;
  suggestedCategory?: ContactCategory;
  onPick: (ct: Contact) => void;
  onPickPhone: (ct: DeviceContact) => void;
  /** Given when someone is already chosen and the picker can close without changing it. */
  onDone?: () => void;
}) {
  const { c } = useTheme();
  const layer = useLayer();
  const [q, setQ] = useState('');
  const [dialpad, setDialpad] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const query = q.trim();
  const all = useContacts('');
  const search = useContacts(query);
  const calls = useCalls();
  const device = useDeviceContacts();
  const input = useRef<TextInputRef>(null);

  const saved = useMemo(() => all.data?.items ?? [], [all.data]);
  const savedPhones = useMemo(() => new Set(saved.map(ct => ct.phone)), [saved]);
  const recent = useMemo(() => recentlyCalled(calls.data?.items ?? [], saved), [calls.data, saved]);
  const best = suggestedCategory ? saved.filter(ct => ct.category === suggestedCategory).slice(0, RECENT_MAX) : [];
  const strip = best.length ? best : recent;

  const rows: Row[] = [
    ...(query ? search.data?.items ?? [] : saved).map(ct => ({
      key: ct.id, testID: `pick-${ct.id}`, name: ct.name, sub: `${ct.tag ? `${ct.tag} · ` : ''}${LANG[ct.language].name}`,
      hue: ct.hue, initials: ct.initials, on: ct.id === contactId, go: () => onPick(ct),
    })),
    ...(all.data ? matchDeviceContacts(device.contacts ?? [], query, savedPhones) : []).map(ct => ({
      key: ct.phone, testID: `pick-device-${ct.phone}`, name: ct.name, sub: formatPhone(ct.phone),
      hue: hueOf(ct.name), initials: initialsOf(ct.name), on: ct.phone === devicePhone, go: () => onPickPhone(ct),
    })),
  ].sort((a, b) => a.name.localeCompare(b.name));

  const typed = typedNumber(query);
  const known = typed ? savedPhones.has(typed) || Boolean(device.contacts?.some(ct => ct.phone === typed)) : false;

  const toggleDialpad = () => {
    setDialpad(d => !d);
    // Android only swaps the keyboard when the field is focused again.
    input.current?.blur();
    setTimeout(() => input.current?.focus(), 60);
  };

  const showDeviceContacts = async () => {
    const res = await device.load();
    if (res.ok) {
      if (!res.contacts.length) layer.toast('No contacts with a dialable number on this phone', 'alert');
    } else if (res.reason === 'denied') {
      layer.toast('Allow contacts for Callmate in your phone’s settings', 'alert');
      void Linking.openSettings().catch(() => {});
    } else layer.toast(res.reason === 'failed' ? `Couldn’t read this phone’s contacts: ${res.detail}` : 'This build can’t read the phone’s contacts', 'alert');
  };

  const label = (text: string) => (
    <Txt s={11} w={700} ls={0.06} upper color={c.muted} style={{ paddingTop: 12, paddingBottom: 4, paddingHorizontal: 14 }}>{text}</Txt>
  );

  return (
    <Card r={20} testID="who" style={{ overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 14, paddingRight: 6, borderBottomWidth: 1, borderBottomColor: c.line }}>
        <Icon name="search" size={16} color={c.muted} />
        <TextInput
          ref={input}
          testID="contact-search"
          value={q}
          onChangeText={text => { setQ(text); setShown(PAGE); }}
          keyboardType={dialpad ? 'phone-pad' : 'default'}
          placeholder={dialpad ? 'Type a number' : 'Name or number'}
          accessibilityLabel="Search contacts or type a number"
          placeholderTextColor={c.muted}
          underlineColorAndroid="transparent"
          autoCorrect={false}
          style={{
            flex: 1, height: 48, fontSize: 15, color: c.ink,
            fontFamily: isWeb ? webStack('body', 400) : familyFor('body', 400), outlineStyle: 'none',
          } as object}
        />
        {onDone ? (
          <Press onPress={onDone} hitSlop={8} style={{ paddingHorizontal: 6 }}>
            <Txt s={13} w={600} color={c.brandText}>Done</Txt>
          </Press>
        ) : null}
        {!isWeb ? (
          <Press testID="dialpad" onPress={toggleDialpad} activeBg={c.surface2} accessibilityLabel={dialpad ? 'Show letters keyboard' : 'Show number keyboard'}
            style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="dial" size={20} color={dialpad ? c.brandText : c.muted} />
          </Press>
        ) : null}
      </View>

      {typed && !known ? (
        <Press testID="pick-number" onPress={() => onPickPhone({ name: formatPhone(typed), phone: typed })} activeBg={c.surface2}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12, height: ROW_H, paddingHorizontal: 14 }}>
          <View style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: c.brandSoft }}>
            <Icon name="phone" size={17} color={c.brandText} />
          </View>
          <Txt w={700} tabular color={c.brandText}>{`Use ${formatPhone(typed)}`}</Txt>
        </Press>
      ) : null}

      {!query && strip.length ? (
        <View testID="recent-contacts">
          {label(best.length && suggestedCategory ? `Best for this · ${CONTACT_CATEGORY_INFO[suggestedCategory].label}` : 'Recent')}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 6, paddingBottom: 12, paddingHorizontal: 10, gap: 4 }}>
            {strip.map(ct => {
              const on = ct.id === contactId;
              return (
                <Press key={ct.id} testID={`recent-${ct.id}`} onPress={() => onPick(ct)} scaleTo={0.95} accessibilityLabel={ct.name}
                  style={{ width: 74, alignItems: 'center', gap: 4 }}>
                  <View style={{ padding: 2, borderRadius: 26, borderWidth: 2, borderColor: on ? c.brand : 'transparent' }}>
                    <Avatar hue={ct.hue} initials={ct.initials} size={44} fontSize={14} />
                  </View>
                  <Txt s={12} w={on ? 700 : 500} lh={1.2} align="center" numberOfLines={1} color={on ? c.brandText : c.ink}>{shortName(ct.name)}</Txt>
                </Press>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {rows.length ? (
        <View style={!query && strip.length ? { borderTopWidth: 1, borderTopColor: c.line } : null}>
          {!query ? label('Contacts') : null}
          <ScrollView
            testID="contact-list"
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
            scrollEventThrottle={64}
            style={{ maxHeight: LIST_H }}
            onScroll={({ nativeEvent: e }) => {
              if (shown < rows.length && e.contentOffset.y + e.layoutMeasurement.height > e.contentSize.height - LIST_H) setShown(n => n + PAGE);
            }}
          >
            {rows.slice(0, shown).map(r => (
              <Press key={r.key} testID={r.testID} onPress={r.go} activeBg={c.surface2}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: ROW_H, paddingVertical: 8, paddingHorizontal: 14 }}>
                <Avatar hue={r.hue} initials={r.initials} size={38} fontSize={13} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Txt w={700} numberOfLines={1}>{r.name}</Txt>
                  <Txt s={12} tabular color={c.muted} numberOfLines={1}>{r.sub}</Txt>
                </View>
                {r.on ? <Icon name="check" size={18} color={c.brandText} /> : null}
              </Press>
            ))}
          </ScrollView>
        </View>
      ) : query && search.data && !typed ? (
        <View style={{ paddingVertical: 20, paddingHorizontal: 16 }}><Txt align="center" color={c.muted}>No match</Txt></View>
      ) : null}

      {!device.contacts && !isWeb ? (
        <Press testID="show-device-contacts" disabled={device.loading} onPress={() => { void showDeviceContacts(); }} activeBg={c.surface2}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 14, borderTopWidth: 1, borderTopColor: c.line }}>
          <Icon name="book" size={18} color={c.brandText} />
          <View style={{ flex: 1 }}>
            <Txt s={14} w={600} color={c.brandText}>{device.loading ? 'Reading contacts…' : 'Show my phone contacts'}</Txt>
            <Txt s={12} color={c.muted}>They stay on your phone. Only someone you call is saved.</Txt>
          </View>
        </Press>
      ) : null}
    </Card>
  );
}
