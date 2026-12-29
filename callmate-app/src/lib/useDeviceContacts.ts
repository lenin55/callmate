import { useCallback, useEffect, useState } from 'react';
import { hasDeviceContactsPermission, readDeviceContacts, type DeviceContact, type DeviceContactsResult } from './deviceContacts';

/** Kept in memory only, so the list is instant the next time the screen opens. Never stored or uploaded. */
let cached: DeviceContact[] | null = null;
export function clearDeviceContactsCache(): void {
  cached = null;
}

/** The phone's own contacts, for picking someone to call. Reads them without asking if access was already given. */
export function useDeviceContacts() {
  const [contacts, setContacts] = useState<DeviceContact[] | null>(cached);
  const [loading, setLoading] = useState(false);

  /** Asks for access if needed. */
  const load = useCallback(async (): Promise<DeviceContactsResult> => {
    setLoading(true);
    const res = await readDeviceContacts();
    if (res.ok) {
      cached = res.contacts;
      setContacts(res.contacts);
    }
    setLoading(false);
    return res;
  }, []);

  useEffect(() => {
    let alive = true;
    void hasDeviceContactsPermission().then(granted => {
      if (!alive) return;
      if (granted) void load();
      else {
        // Access was taken away in Settings: drop what we had.
        cached = null;
        setContacts(null);
      }
    });
    return () => { alive = false; };
  }, [load]);

  return { contacts, loading, load };
}

/** Phone contacts matching a name or number, without the ones already saved in Callmate. */
export function matchDeviceContacts(contacts: DeviceContact[], query: string, savedPhones: ReadonlySet<string>): DeviceContact[] {
  const q = query.trim().toLowerCase();
  const digits = q.replace(/\D/g, '').replace(/^0+/, '');
  const byNumber = digits.length > 0 && /^[\d\s+()-]+$/.test(q);
  return contacts.filter(ct => !savedPhones.has(ct.phone)
    && (!q || ct.name.toLowerCase().includes(q) || (byNumber && ct.phone.includes(digits))));
}
