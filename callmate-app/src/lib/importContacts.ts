import type { ContactBulkImport } from '@callmate/shared';
import { importContacts } from './api/queries';

/** POST /v1/contacts/import takes at most 200 rows, so a big address book goes up in batches. */
export async function importContactsInBatches(contacts: ContactBulkImport['contacts'], replaceDemo: boolean) {
  let imported = 0;
  let removedDemo = 0;
  for (let i = 0; i < contacts.length; i += 200) {
    const res = await importContacts({ contacts: contacts.slice(i, i + 200), replaceDemo: replaceDemo && i === 0 });
    imported += res.imported;
    removedDemo += res.removedDemo;
  }
  return { imported, removedDemo };
}
