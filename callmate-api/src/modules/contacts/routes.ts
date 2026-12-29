import type { FastifyInstance } from 'fastify';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import {
  ClearDemoContactsResZ, ContactBulkImportResZ, ContactBulkImportZ, ContactCategoryZ, ContactCreateZ,
  ContactMemoryCreateZ, ContactMemoryPatchZ, ContactMemoryZ, ContactPatchZ, ContactSyncResZ, ContactSyncZ,
  ContactTimelineZ, ContactZ, hueOf, initialsOf, SEEDED_DEMO_CONTACTS, SEEDED_DEMO_LEGACY_PHONES,
} from '@callmate/shared';
import { isBlockedDialNumber } from '../../lib/dial-safety';
import { callSummaryDto, callbackDto, contactDto, contactMemoryDto } from '../../lib/dto';
import { badRequest, notFound } from '../../lib/errors';
import { IdParamsZ, typed } from '../../lib/route';
import { loadSettings } from '../me/service';

/** Well-known seeded demo contact numbers so users on a demo-seeded account can clear them in 1 tap. */
const DEMO_CONTACT_WHERE: Prisma.SavedContactWhereInput = {
  OR: [{ phone: { in: SEEDED_DEMO_LEGACY_PHONES } }, ...SEEDED_DEMO_CONTACTS.map(({ name, phone }) => ({ name, phone }))],
};

export async function contactRoutes(app: FastifyInstance) {
  const r = typed(app);
  const { prisma, userEvents } = app.ctx;

  const ownContact = async (userId: string, id: string) => {
    const c = await prisma.savedContact.findFirst({ where: { id, userId } });
    if (!c) throw notFound('Contact');
    return c;
  };

  r.get('/contacts', {
    schema: {
      tags: ['contacts'],
      querystring: z.object({ q: z.string().optional(), category: ContactCategoryZ.optional() }),
      response: { 200: z.object({ items: z.array(ContactZ) }) },
    },
  }, async req => {
    const q = req.query.q?.trim();
    const digits = q?.replace(/[^\d+]/g, '');
    const where: Prisma.SavedContactWhereInput = {
      userId: req.currentUser.id,
      ...(req.query.category ? { category: req.query.category } : {}),
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { tag: { contains: q, mode: 'insensitive' } },
              ...(digits && digits.length >= 2 ? [{ phone: { contains: digits } }] : []),
            ],
          }
        : {}),
    };
    const [items, memCounts] = await Promise.all([
      prisma.savedContact.findMany({ where, orderBy: { name: 'asc' } }),
      prisma.contactMemory.groupBy({
        by: ['contactId', 'status'],
        where: { userId: req.currentUser.id, status: { in: ['SAVED', 'SUGGESTED'] } },
        _count: { _all: true },
      }),
    ]);
    const countsById = new Map<string, { saved: number; pending: number }>();
    for (const row of memCounts) {
      const entry = countsById.get(row.contactId) ?? { saved: 0, pending: 0 };
      if (row.status === 'SAVED') entry.saved += row._count._all;
      if (row.status === 'SUGGESTED') entry.pending += row._count._all;
      countsById.set(row.contactId, entry);
    }
    return {
      items: items.map(c => {
        const mc = countsById.get(c.id);
        return contactDto(c, { savedMemoryCount: mc?.saved ?? 0, pendingMemoryCount: mc?.pending ?? 0 });
      }),
    };
  });

  r.get('/contacts/:id', { schema: { tags: ['contacts'], params: IdParamsZ, response: { 200: ContactZ } } }, async req => {
    const c = await ownContact(req.currentUser.id, req.params.id);
    const [savedMemoryCount, pendingMemoryCount] = await Promise.all([
      prisma.contactMemory.count({ where: { userId: req.currentUser.id, contactId: c.id, status: 'SAVED' } }),
      prisma.contactMemory.count({ where: { userId: req.currentUser.id, contactId: c.id, status: 'SUGGESTED' } }),
    ]);
    return contactDto(c, { savedMemoryCount, pendingMemoryCount });
  });

  r.post('/contacts', { schema: { tags: ['contacts'], body: ContactCreateZ, response: { 200: ContactZ } } }, async req => {
    const b = req.body;
    if (isBlockedDialNumber(b.phone)) throw badRequest('BLOCKED_NUMBER', 'Callmate never calls emergency or short-code numbers');
    const settings = await loadSettings(prisma, req.currentUser);
    const c = await prisma.savedContact.create({
      data: {
        userId: req.currentUser.id, name: b.name, phone: b.phone, tag: b.tag ?? null,
        language: b.language ?? settings.defaultLanguage, hue: hueOf(b.name), initials: initialsOf(b.name),
        category: b.category ?? 'PERSONAL', tone: b.tone ?? 'WARM', vipBypass: b.vipBypass ?? (b.category === 'VIP'),
      },
    });
    userEvents.publish(req.currentUser.id, { type: 'contacts.changed' });
    return contactDto(c, { savedMemoryCount: 0, pendingMemoryCount: 0 });
  });

  r.patch('/contacts/:id', {
    schema: { tags: ['contacts'], params: IdParamsZ, body: ContactPatchZ, response: { 200: ContactZ } },
  }, async req => {
    const existing = await ownContact(req.currentUser.id, req.params.id);
    const b = req.body;
    if (b.phone && isBlockedDialNumber(b.phone)) throw badRequest('BLOCKED_NUMBER', 'Callmate never calls emergency or short-code numbers');
    const updated = await prisma.savedContact.update({
      where: { id: existing.id },
      data: {
        ...(b.name !== undefined ? { name: b.name, hue: hueOf(b.name), initials: initialsOf(b.name) } : {}),
        ...(b.phone !== undefined ? { phone: b.phone } : {}),
        ...(b.tag !== undefined ? { tag: b.tag } : {}),
        ...(b.language !== undefined ? { language: b.language } : {}),
        ...(b.category !== undefined ? { category: b.category } : {}),
        ...(b.tone !== undefined ? { tone: b.tone } : {}),
        ...(b.vipBypass !== undefined ? { vipBypass: b.vipBypass } : {}),
      },
    });
    const [savedMemoryCount, pendingMemoryCount] = await Promise.all([
      prisma.contactMemory.count({ where: { userId: req.currentUser.id, contactId: updated.id, status: 'SAVED' } }),
      prisma.contactMemory.count({ where: { userId: req.currentUser.id, contactId: updated.id, status: 'SUGGESTED' } }),
    ]);
    userEvents.publish(req.currentUser.id, { type: 'contacts.changed' });
    return contactDto(updated, { savedMemoryCount, pendingMemoryCount });
  });

  r.delete('/contacts/:id', { schema: { tags: ['contacts'], params: IdParamsZ } }, async (req, reply) => {
    const res = await prisma.savedContact.deleteMany({ where: { id: req.params.id, userId: req.currentUser.id } });
    if (!res.count) throw notFound('Contact');
    userEvents.publish(req.currentUser.id, { type: 'contacts.changed' });
    return reply.code(204).send();
  });

  r.get('/contacts/:id/memories', {
    schema: { tags: ['contacts'], params: IdParamsZ, response: { 200: z.object({ items: z.array(ContactMemoryZ) }) } },
  }, async req => {
    await ownContact(req.currentUser.id, req.params.id);
    const rows = await prisma.contactMemory.findMany({
      where: { userId: req.currentUser.id, contactId: req.params.id, status: { not: 'DISMISSED' } },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    });
    return { items: rows.map(contactMemoryDto) };
  });

  r.post('/contacts/:id/memories', {
    schema: { tags: ['contacts'], params: IdParamsZ, body: ContactMemoryCreateZ, response: { 200: ContactMemoryZ } },
  }, async req => {
    await ownContact(req.currentUser.id, req.params.id);
    const created = await prisma.contactMemory.create({
      data: {
        userId: req.currentUser.id,
        contactId: req.params.id,
        fact: req.body.fact,
        source: 'USER',
        status: 'SAVED',
      },
    });
    userEvents.publish(req.currentUser.id, { type: 'contacts.changed' });
    return contactMemoryDto(created);
  });

  r.patch('/contacts/:id/memories/:mid', {
    schema: {
      tags: ['contacts'],
      params: z.object({ id: z.string(), mid: z.string() }),
      body: ContactMemoryPatchZ,
      response: { 200: ContactMemoryZ },
    },
  }, async req => {
    await ownContact(req.currentUser.id, req.params.id);
    const existing = await prisma.contactMemory.findFirst({
      where: { id: req.params.mid, contactId: req.params.id, userId: req.currentUser.id },
    });
    if (!existing) throw notFound('Memory');
    const updated = await prisma.contactMemory.update({
      where: { id: existing.id },
      data: {
        ...(req.body.fact !== undefined ? { fact: req.body.fact } : {}),
        ...(req.body.status !== undefined ? { status: req.body.status } : {}),
      },
    });
    userEvents.publish(req.currentUser.id, { type: 'contacts.changed' });
    return contactMemoryDto(updated);
  });

  r.delete('/contacts/:id/memories/:mid', {
    schema: { tags: ['contacts'], params: z.object({ id: z.string(), mid: z.string() }) },
  }, async (req, reply) => {
    await ownContact(req.currentUser.id, req.params.id);
    const res = await prisma.contactMemory.deleteMany({
      where: { id: req.params.mid, contactId: req.params.id, userId: req.currentUser.id },
    });
    if (!res.count) throw notFound('Memory');
    userEvents.publish(req.currentUser.id, { type: 'contacts.changed' });
    return reply.code(204).send();
  });

  r.get('/contacts/:id/timeline', {
    schema: { tags: ['contacts'], params: IdParamsZ, response: { 200: ContactTimelineZ } },
  }, async req => {
    const contact = await ownContact(req.currentUser.id, req.params.id);
    const userId = req.currentUser.id;
    const [memories, calls, callbacks] = await Promise.all([
      prisma.contactMemory.findMany({
        where: { userId, contactId: contact.id, status: { not: 'DISMISSED' } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.call.findMany({
        where: { userId, OR: [{ contactId: contact.id }, { number: contact.phone }] },
        include: { followUps: { where: { done: false }, orderBy: { idx: 'asc' } } },
        orderBy: { startedAt: 'desc' },
        take: 30,
      }),
      prisma.callback.findMany({
        where: { userId, OR: [{ contactId: contact.id }, { targetPhone: contact.phone }] },
        orderBy: { scheduledFor: 'desc' },
        take: 20,
      }),
    ]);

    const savedCount = memories.filter(m => m.status === 'SAVED').length;
    const pendingCount = memories.filter(m => m.status === 'SUGGESTED').length;
    const openFollowUps = calls.flatMap(call =>
      call.followUps.map(f => ({
        id: f.id,
        callId: call.id,
        callName: call.name,
        text: f.text,
        done: f.done,
        startedAt: call.startedAt.toISOString(),
      })),
    );

    return {
      contact: contactDto(contact, { savedMemoryCount: savedCount, pendingMemoryCount: pendingCount }),
      memories: memories.map(contactMemoryDto),
      calls: calls.map(callSummaryDto),
      openFollowUps,
      callbacks: callbacks.map(callbackDto),
    };
  });

  r.get('/contacts/salt', { schema: { tags: ['contacts'], response: { 200: z.object({ salt: z.string() }) } } }, async req => ({ salt: req.currentUser.contactSalt }));

  r.post('/contacts/sync', { schema: { tags: ['contacts'], body: ContactSyncZ, response: { 200: ContactSyncResZ } } }, async req => {
    const userId = req.currentUser.id;
    const hashes = [...new Set(req.body.hashes)];
    await prisma.$transaction([
      ...(req.body.replace ? [prisma.contactHash.deleteMany({ where: { userId } })] : []),
      prisma.contactHash.createMany({ data: hashes.map(hash => ({ userId, hash })), skipDuplicates: true }),
    ]);
    const stored = await prisma.contactHash.count({ where: { userId } });
    return { stored, salt: req.currentUser.contactSalt };
  });

  r.post('/contacts/import', {
    schema: { tags: ['contacts'], body: ContactBulkImportZ, response: { 200: ContactBulkImportResZ } },
  }, async req => {
    const userId = req.currentUser.id;
    const settings = await loadSettings(prisma, req.currentUser);
    let removedDemo = 0;

    if (req.body.replaceDemo) {
      const del = await prisma.savedContact.deleteMany({
        where: { userId, ...DEMO_CONTACT_WHERE },
      });
      removedDemo = del.count;
    }

    const existing = await prisma.savedContact.findMany({ where: { userId } });
    const byPhone = new Map(existing.map(c => [c.phone, c]));
    let imported = 0;

    // A whole address book arrives here (200 rows per request), so new contacts go in with one createMany
    // and only genuinely changed rows cost an UPDATE.
    const creates: Prisma.SavedContactCreateManyInput[] = [];
    const updates: Prisma.SavedContactUpdateArgs[] = [];
    const seen = new Set<string>();

    for (const item of req.body.contacts) {
      if (isBlockedDialNumber(item.phone) || seen.has(item.phone)) continue;
      seen.add(item.phone);
      const found = byPhone.get(item.phone);
      if (found) {
        const data = {
          name: item.name,
          hue: hueOf(item.name),
          initials: initialsOf(item.name),
          ...(item.tag !== undefined ? { tag: item.tag } : {}),
          ...(item.category !== undefined ? { category: item.category } : {}),
          ...(item.tone !== undefined ? { tone: item.tone } : {}),
          ...(item.vipBypass !== undefined ? { vipBypass: item.vipBypass } : {}),
        };
        const unchanged = Object.entries(data).every(([k, v]) => found[k as keyof typeof found] === v);
        if (!unchanged) updates.push({ where: { id: found.id }, data });
      } else {
        creates.push({
          userId,
          name: item.name,
          phone: item.phone,
          tag: item.tag ?? null,
          language: item.language ?? settings.defaultLanguage,
          hue: hueOf(item.name),
          initials: initialsOf(item.name),
          category: item.category ?? 'PERSONAL',
          tone: item.tone ?? 'WARM',
          vipBypass: item.vipBypass ?? (item.category === 'VIP'),
        });
      }
      imported += 1;
    }

    if (creates.length || updates.length) {
      await prisma.$transaction([
        ...(creates.length ? [prisma.savedContact.createMany({ data: creates, skipDuplicates: true })] : []),
        ...updates.map(args => prisma.savedContact.update(args)),
      ]);
    }

    const allContacts = await prisma.savedContact.findMany({
      where: { userId },
      orderBy: { name: 'asc' },
    });
    userEvents.publish(userId, { type: 'contacts.changed' });
    return {
      imported,
      removedDemo,
      items: allContacts.map(c => contactDto(c, { savedMemoryCount: 0, pendingMemoryCount: 0 })),
    };
  });

  r.delete('/contacts/demo', {
    schema: { tags: ['contacts'], response: { 200: ClearDemoContactsResZ } },
  }, async req => {
    const userId = req.currentUser.id;
    const del = await prisma.savedContact.deleteMany({
      where: { userId, ...DEMO_CONTACT_WHERE },
    });
    userEvents.publish(userId, { type: 'contacts.changed' });
    return { deletedContacts: del.count };
  });
}
