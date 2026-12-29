import type { FastifyInstance } from 'fastify';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import {
  AdminBusinessModerateZ, AdminBusinessProfileZ, AdminCallbackZ, BusinessModerationStatusZ,
  CallbackStatusZ, FeedItemTypeZ, PageZ, PlaybookPatchZ, PlaybookUpsertZ, PlaybookZ,
  type LangId, maskPhone,
} from '@callmate/shared';
import { adminActor, audit } from '../../lib/audit';
import { playbookDto } from '../../lib/dto';
import { conflict, notFound } from '../../lib/errors';
import { IdParamsZ, pageArgs, typed } from '../../lib/route';

const slugify = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || `playbook-${Date.now()}`;

export async function adminSolopreneurRoutes(app: FastifyInstance) {
  const r = typed(app);
  const { prisma } = app.ctx;
  const adminOnly = { preHandler: app.requireAdminRole('ADMIN') };

  r.get('/callbacks', {
    schema: {
      tags: ['admin'],
      querystring: z.object({ status: CallbackStatusZ.optional(), cursor: z.string().optional() }),
      response: { 200: PageZ(AdminCallbackZ) },
    },
  }, async req => {
    const where: Prisma.CallbackWhereInput = req.query.status ? { status: req.query.status } : {};
    const page = pageArgs(req.query.cursor);
    const [rows, total] = await Promise.all([
      prisma.callback.findMany({
        where,
        include: { user: { select: { displayName: true, phone: true, email: true } } },
        orderBy: [{ scheduledFor: 'desc' }, { createdAt: 'desc' }],
        skip: page.skip,
        take: page.take,
      }),
      prisma.callback.count({ where }),
    ]);
    return {
      items: rows.map(cb => ({
        id: cb.id,
        userId: cb.userId,
        userName: cb.user.displayName,
        userPhoneMasked: cb.user.phone ? maskPhone(cb.user.phone) : (cb.user.email ?? 'Google account'),
        targetName: cb.targetName,
        targetPhoneMasked: maskPhone(cb.targetPhone),
        reason: cb.reason,
        scheduledFor: cb.scheduledFor.toISOString(),
        mode: cb.mode,
        status: cb.status,
        language: cb.language as LangId,
        confirmedAt: cb.confirmedAt?.toISOString() ?? null,
        createdAt: cb.createdAt.toISOString(),
      })),
      total,
      nextCursor: page.next(rows.length, total),
    };
  });

  r.get('/business-profiles', {
    schema: {
      tags: ['admin'],
      querystring: z.object({
        status: BusinessModerationStatusZ.optional(),
        q: z.string().optional(),
        cursor: z.string().optional(),
      }),
      response: { 200: PageZ(AdminBusinessProfileZ) },
    },
  }, async req => {
    const q = req.query.q?.trim();
    const where: Prisma.BusinessProfileWhereInput = {
      ...(req.query.status ? { moderationStatus: req.query.status } : {}),
      ...(q
        ? {
            OR: [
              { businessName: { contains: q, mode: 'insensitive' } },
              { category: { contains: q, mode: 'insensitive' } },
              { city: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const page = pageArgs(req.query.cursor);
    const [rows, total] = await Promise.all([
      prisma.businessProfile.findMany({
        where,
        include: {
          user: { select: { displayName: true, phone: true, email: true } },
          feedItems: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
        },
        orderBy: { updatedAt: 'desc' },
        skip: page.skip,
        take: page.take,
      }),
      prisma.businessProfile.count({ where }),
    ]);
    return {
      items: rows.map(bp => ({
        userId: bp.userId,
        userName: bp.user.displayName,
        userPhoneMasked: bp.user.phone ? maskPhone(bp.user.phone) : (bp.user.email ?? 'Google account'),
        businessName: bp.businessName,
        category: bp.category,
        city: bp.city,
        workingHours: bp.workingHours ?? null,
        enabled: bp.enabled,
        moderationStatus: bp.moderationStatus,
        moderationNote: bp.moderationNote ?? null,
        moderatedAt: bp.moderatedAt?.toISOString() ?? null,
        feedCount: bp.feedItems.length,
        feedPreview: bp.feedItems.slice(0, 4).map(f => ({
          type: f.type as z.infer<typeof FeedItemTypeZ>,
          title: f.title,
          active: f.active,
        })),
        updatedAt: bp.updatedAt.toISOString(),
      })),
      total,
      nextCursor: page.next(rows.length, total),
    };
  });

  r.post('/business-profiles/:id/moderate', {
    ...adminOnly,
    schema: {
      tags: ['admin'],
      params: IdParamsZ,
      body: AdminBusinessModerateZ,
      response: { 200: AdminBusinessProfileZ },
    },
  }, async req => {
    const existing = await prisma.businessProfile.findUnique({ where: { userId: req.params.id } });
    if (!existing) throw notFound('Business profile');
    const updated = await prisma.businessProfile.update({
      where: { userId: req.params.id },
      data: {
        moderationStatus: req.body.status,
        moderationNote: req.body.note,
        moderatedAt: new Date(),
        moderatedBy: req.currentAdmin.email,
      },
      include: {
        user: { select: { displayName: true, phone: true, email: true } },
        feedItems: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
      },
    });
    await audit(prisma, adminActor(req.currentAdmin), 'business_profile.moderated', {
      targetType: 'businessProfile',
      targetId: updated.userId,
      reason: req.body.note,
      meta: { status: req.body.status, businessName: updated.businessName },
    });
    return {
      userId: updated.userId,
      userName: updated.user.displayName,
      userPhoneMasked: updated.user.phone ? maskPhone(updated.user.phone) : (updated.user.email ?? 'Google account'),
      businessName: updated.businessName,
      category: updated.category,
      city: updated.city,
      workingHours: updated.workingHours ?? null,
      enabled: updated.enabled,
      moderationStatus: updated.moderationStatus,
      moderationNote: updated.moderationNote ?? null,
      moderatedAt: updated.moderatedAt?.toISOString() ?? null,
      feedCount: updated.feedItems.length,
      feedPreview: updated.feedItems.slice(0, 4).map(f => ({
        type: f.type as z.infer<typeof FeedItemTypeZ>,
        title: f.title,
        active: f.active,
      })),
      updatedAt: updated.updatedAt.toISOString(),
    };
  });

  r.get('/playbooks', {
    schema: { tags: ['admin'], response: { 200: z.object({ items: z.array(PlaybookZ) }) } },
  }, async () => {
    const rows = await prisma.playbook.findMany({ orderBy: [{ sortOrder: 'asc' }, { title: 'asc' }] });
    return { items: rows.map(playbookDto) };
  });

  r.post('/playbooks', {
    ...adminOnly,
    schema: { tags: ['admin'], body: PlaybookUpsertZ, response: { 200: PlaybookZ } },
  }, async req => {
    const b = req.body;
    const slug = b.slug ?? slugify(b.title);
    if (await prisma.playbook.findUnique({ where: { slug } })) {
      throw conflict('DUPLICATE_SLUG', `A playbook with slug "${slug}" already exists`);
    }
    const row = await prisma.playbook.create({
      data: {
        slug,
        title: b.title,
        category: b.category,
        description: b.description,
        goalTemplate: b.goalTemplate,
        defaultPlan: b.defaultPlan,
        suggestedCategory: b.suggestedCategory ?? null,
        defaultLanguage: b.defaultLanguage,
        badge: b.badge ?? null,
        active: b.active,
        sortOrder: b.sortOrder,
      },
    });
    await audit(prisma, adminActor(req.currentAdmin), 'playbook.created', {
      targetType: 'playbook',
      targetId: row.id,
      meta: { slug: row.slug, title: row.title },
    });
    return playbookDto(row);
  });

  r.patch('/playbooks/:id', {
    ...adminOnly,
    schema: { tags: ['admin'], params: IdParamsZ, body: PlaybookPatchZ, response: { 200: PlaybookZ } },
  }, async req => {
    const existing = await prisma.playbook.findUnique({ where: { id: req.params.id } });
    if (!existing) throw notFound('Playbook');
    const b = req.body;
    const row = await prisma.playbook.update({
      where: { id: existing.id },
      data: {
        ...(b.slug !== undefined ? { slug: b.slug } : {}),
        ...(b.title !== undefined ? { title: b.title } : {}),
        ...(b.category !== undefined ? { category: b.category } : {}),
        ...(b.description !== undefined ? { description: b.description } : {}),
        ...(b.goalTemplate !== undefined ? { goalTemplate: b.goalTemplate } : {}),
        ...(b.defaultPlan !== undefined ? { defaultPlan: b.defaultPlan } : {}),
        ...(b.suggestedCategory !== undefined ? { suggestedCategory: b.suggestedCategory } : {}),
        ...(b.defaultLanguage !== undefined ? { defaultLanguage: b.defaultLanguage } : {}),
        ...(b.badge !== undefined ? { badge: b.badge } : {}),
        ...(b.active !== undefined ? { active: b.active } : {}),
        ...(b.sortOrder !== undefined ? { sortOrder: b.sortOrder } : {}),
      },
    });
    await audit(prisma, adminActor(req.currentAdmin), 'playbook.updated', {
      targetType: 'playbook',
      targetId: row.id,
      meta: { slug: row.slug, active: row.active },
    });
    return playbookDto(row);
  });

  r.delete('/playbooks/:id', {
    ...adminOnly,
    schema: { tags: ['admin'], params: IdParamsZ },
  }, async (req, reply) => {
    const existing = await prisma.playbook.findUnique({ where: { id: req.params.id } });
    if (!existing) throw notFound('Playbook');
    await prisma.playbook.delete({ where: { id: existing.id } });
    await audit(prisma, adminActor(req.currentAdmin), 'playbook.deleted', {
      targetType: 'playbook',
      targetId: existing.id,
      meta: { slug: existing.slug, title: existing.title },
    });
    return reply.code(204).send();
  });
}
