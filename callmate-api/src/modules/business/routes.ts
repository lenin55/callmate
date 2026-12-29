import type { FastifyInstance } from 'fastify';
import {
  BusinessProfileDraftResZ, BusinessProfileGenerateZ, BusinessProfileResZ, BusinessProfileUpsertZ,
  FeedItemCreateZ, FeedItemPatchZ, FeedItemZ,
} from '@callmate/shared';
import { businessProfileDto, feedItemDto } from '../../lib/dto';
import { notFound } from '../../lib/errors';
import { IdParamsZ, typed } from '../../lib/route';
import { generateStarterBusinessDraft } from '../../providers/mock/solopreneur';

export async function businessRoutes(app: FastifyInstance) {
  const r = typed(app);
  const { prisma, agent } = app.ctx;

  const loadBrief = async (userId: string) => {
    const bp = await prisma.businessProfile.findUnique({
      where: { userId },
      include: { feedItems: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] } },
    });
    return {
      profile: bp ? businessProfileDto(bp) : null,
      items: bp ? bp.feedItems.map(feedItemDto) : [],
    };
  };

  const ensureProfile = async (userId: string) => {
    const bp = await prisma.businessProfile.findUnique({ where: { userId } });
    if (!bp) throw notFound('Business profile');
    return bp;
  };

  r.get('/business-profile', {
    schema: { tags: ['business'], response: { 200: BusinessProfileResZ } },
  }, req => loadBrief(req.currentUser.id));

  r.put('/business-profile', {
    schema: { tags: ['business'], body: BusinessProfileUpsertZ, response: { 200: BusinessProfileResZ } },
  }, async req => {
    const b = req.body;
    await prisma.businessProfile.upsert({
      where: { userId: req.currentUser.id },
      update: {
        businessName: b.businessName,
        category: b.category,
        city: b.city,
        locationNote: b.locationNote ?? null,
        workingHours: b.workingHours ?? null,
        vibe: b.vibe ?? null,
        targetCustomers: b.targetCustomers ?? null,
        greetingContext: b.greetingContext ?? null,
        enabled: b.enabled,
      },
      create: {
        userId: req.currentUser.id,
        businessName: b.businessName,
        category: b.category,
        city: b.city,
        locationNote: b.locationNote ?? null,
        workingHours: b.workingHours ?? null,
        vibe: b.vibe ?? null,
        targetCustomers: b.targetCustomers ?? null,
        greetingContext: b.greetingContext ?? null,
        enabled: b.enabled,
      },
    });
    return loadBrief(req.currentUser.id);
  });

  r.post('/business-profile/generate', {
    schema: { tags: ['business'], body: BusinessProfileGenerateZ, response: { 200: BusinessProfileDraftResZ } },
  }, async req => {
    const draft = agent.generateBusinessBrief
      ? agent.generateBusinessBrief(req.body)
      : generateStarterBusinessDraft(req.body);
    if (req.body.save) {
      const userId = req.currentUser.id;
      await prisma.$transaction(async tx => {
        await tx.businessProfile.upsert({
          where: { userId },
          update: draft.profile,
          create: { userId, ...draft.profile },
        });
        await tx.feedItem.deleteMany({ where: { userId } });
        await tx.feedItem.createMany({
          data: draft.items.map(i => ({ userId, ...i })),
        });
      });
    }
    return { ...draft, saved: Boolean(req.body.save) };
  });

  r.post('/business-profile/feed', {
    schema: { tags: ['business'], body: FeedItemCreateZ, response: { 200: FeedItemZ } },
  }, async req => {
    const userId = req.currentUser.id;
    await ensureProfile(userId);
    const maxOrder = await prisma.feedItem.aggregate({ where: { userId }, _max: { sortOrder: true } });
    const item = await prisma.feedItem.create({
      data: {
        userId,
        type: req.body.type,
        title: req.body.title,
        content: req.body.content,
        priceHint: req.body.priceHint ?? null,
        active: req.body.active,
        sortOrder: req.body.sortOrder ?? (maxOrder._max.sortOrder ?? 0) + 1,
      },
    });
    return feedItemDto(item);
  });

  r.patch('/business-profile/feed/:id', {
    schema: { tags: ['business'], params: IdParamsZ, body: FeedItemPatchZ, response: { 200: FeedItemZ } },
  }, async req => {
    const existing = await prisma.feedItem.findFirst({ where: { id: req.params.id, userId: req.currentUser.id } });
    if (!existing) throw notFound('Feed item');
    const b = req.body;
    const updated = await prisma.feedItem.update({
      where: { id: existing.id },
      data: {
        ...(b.type !== undefined ? { type: b.type } : {}),
        ...(b.title !== undefined ? { title: b.title } : {}),
        ...(b.content !== undefined ? { content: b.content } : {}),
        ...(b.priceHint !== undefined ? { priceHint: b.priceHint } : {}),
        ...(b.active !== undefined ? { active: b.active } : {}),
        ...(b.sortOrder !== undefined ? { sortOrder: b.sortOrder } : {}),
      },
    });
    return feedItemDto(updated);
  });

  r.delete('/business-profile/feed/:id', {
    schema: { tags: ['business'], params: IdParamsZ },
  }, async (req, reply) => {
    const res = await prisma.feedItem.deleteMany({ where: { id: req.params.id, userId: req.currentUser.id } });
    if (!res.count) throw notFound('Feed item');
    return reply.code(204).send();
  });
}
