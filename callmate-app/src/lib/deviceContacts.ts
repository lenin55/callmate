/**
 * The device address book (expo-contacts). Names and numbers are read on the phone; only the contacts the
 * user picks are sent to Callmate (POST /v1/contacts/import), because screening needs to know who is a
 * contact and outbound errands need a number to dial.
 *
 * `expo-contacts` is a native module, so it is required lazily: an OTA update delivered to an APK built
 * before this screen existed would otherwise crash on import instead of falling back to manual entry.
 */
import { Platform } from 'react-native';
import { normalizeIndianPhone } from './api/queries';

export interface DeviceContact {
  /** Display name, or the number itself when the address-book entry has no name. */
  name: string;
  /** E.164, as the API expects. */
  phone: string;
}

export type DeviceContactsResult =
  | { ok: true; contacts: DeviceContact[] }
  | { ok: false; reason: 'denied' | 'unavailable' }
  /** The module is there but reading failed; `detail` is the system's message. */
  | { ok: false; reason: 'failed'; detail: string };

/** The API accepts +91 mobiles/landlines and foreign E.164 numbers. */
const DIALABLE = /^(?:\+91\d{10}|\+(?!91)[1-9]\d{7,14})$/;

type ContactsModule = typeof import('expo-contacts');

function loadModule(): ContactsModule | null {
  if (Platform.OS === 'web') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-contacts') as ContactsModule;
  } catch {
    return null; // Native module missing (older build picking up this JS over the air).
  }
}

/** True when the address book can be read without showing a permission prompt. */
export async function hasDeviceContactsPermission(): Promise<boolean> {
  const mod = loadModule();
  if (!mod) return false;
  try {
    return (await mod.getPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/**
 * Asks for READ_CONTACTS (if needed) and returns every address-book entry that has a dialable number,
 * de-duplicated by number and sorted by name. Never throws.
 */
export async function readDeviceContacts(): Promise<DeviceContactsResult> {
  const mod = loadModule();
  if (!mod) return { ok: false, reason: 'unavailable' };
  try {
    const perm = await mod.requestPermissionsAsync();
    if (!perm.granted) return { ok: false, reason: 'denied' };

    const rows = await mod.Contact.getAllDetails(
      [mod.ContactField.FULL_NAME, mod.ContactField.GIVEN_NAME, mod.ContactField.FAMILY_NAME, mod.ContactField.PHONES],
      { sortOrder: mod.ContactsSortOrder.GivenName },
    );

    const byPhone = new Map<string, DeviceContact>();
    for (const row of rows) {
      const name = (row.fullName ?? [row.givenName, row.familyName].filter(Boolean).join(' ')).trim();
      for (const entry of row.phones ?? []) {
        const phone = normalizeIndianPhone(entry.number ?? '');
        if (!DIALABLE.test(phone) || byPhone.has(phone)) continue;
        byPhone.set(phone, { name: name.slice(0, 80) || phone, phone });
      }
    }
    return {
      ok: true,
      contacts: [...byPhone.values()].sort((a, b) => a.name.localeCompare(b.name)),
    };
  } catch (e) {
    return { ok: false, reason: 'failed', detail: e instanceof Error ? e.message : String(e) };
  }
}
