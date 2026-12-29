import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { BlockZ, PhoneZ, formatPhone, SPAM_CATEGORY_LABEL, SpamLookupResZ, SpamReportZ, SpamStatsResZ, type SpamStats } from '@callmate/shared';
import { callSummaryDto } from '../../lib/dto';
import { typed } from '../../lib/route';
import { DAY_MS, istDayInitial, istDayStart } from '../../lib/time';

type Category = keyof typeof SPAM_CATEGORY_LABEL;
const BlockListZ = z.object({ items: z.array(z.object({ number: z.string(), numberDisplay: z.string(), createdAt: z.string() })) });

export async function spamRoutes(app: FastifyInstance) {
  const r = typed(app);
  const { prisma, userEvents } = app.ctx;

  r.get('/spam/lookup', { schema: { tags: ['spam'], querystring: z.object({ number: PhoneZ }), response: { 200: SpamLookupResZ } } }, async req => {
    const number = req.query.number;
    const [reg, block] = await Promise.all([
      prisma.spamNumber.findUnique({ where: { number } }),
      prisma.block.findUnique({ where: { userId_number: { userId: req.currentUser.id, number } } }),
    ]);
    const active = reg?.status === 'ACTIVE';
    return {
      number, isSpam: active, category: active ? (reg.category as Category) : null, label: active ? reg.label : null,
      reports: reg?.reports ?? 0, blockedByMe: !!block,
    };
  });

  r.post('/spam/report', { schema: { tags: ['spam'], body: SpamReportZ } }, async (req, reply) => {
    const userId = req.currentUser.id;
    const b = req.body;
    await prisma.$transaction([
      prisma.spamReport.create({ data: { userId, number: b.number, category: b.category, note: b.note ?? null, callId: b.callId ?? null } }),
      prisma.block.upsert({ where: { userId_number: { userId, number: b.number } }, update: {}, create: { userId, number: b.number } }),
    ]);
    userEvents.publish(userId, { type: 'calls.changed' });
    return reply.code(204).send();
  });

  /** Rolling last 7 IST days ending today (index 6), counted from block events. */
  r.get('/spam/stats', { schema: { tags: ['spam'], response: { 200: SpamStatsResZ } } }, async req => {
    const userId = req.currentUser.id;
    const today = istDayStart();
    const from = new Date(today.getTime() - 6 * DAY_MS);
    const [events, recent] = await Promise.all([
      prisma.spamBlockEvent.findMany({ where: { userId, createdAt: { gte: from } }, select: { createdAt: true, category: true } }),
      prisma.call.findMany({ where: { userId, kind: 'spam' }, orderBy: { startedAt: 'desc' }, take: 10 }),
    ]);
    const week = Array.from({ length: 7 }, () => 0);
    const byCat = new Map<Category, number>();
    for (const e of events) {
      week[Math.min(6, Math.floor((e.createdAt.getTime() - from.getTime()) / DAY_MS))]++;
      const cat = (e.category in SPAM_CATEGORY_LABEL ? e.category : 'other') as Category;
      byCat.set(cat, (byCat.get(cat) ?? 0) + 1);
    }
    const stats: SpamStats = {
      week,
      weekLabels: week.map((_, i) => istDayInitial(new Date(from.getTime() + i * DAY_MS))),
      todayIndex: 6,
      total: events.length,
      byCategory: [...byCat].sort((a, b) => b[1] - a[1]).map(([category, count]) => ({ category, label: SPAM_CATEGORY_LABEL[category], count })),
      recent: recent.map(callSummaryDto),
    };
    return stats;
  });

  r.get('/blocks', { schema: { tags: ['spam'], response: { 200: BlockListZ } } }, async req => {
    const rows = await prisma.block.findMany({ where: { userId: req.currentUser.id }, orderBy: { createdAt: 'desc' } });
    return { items: rows.map(b => ({ number: b.number, numberDisplay: formatPhone(b.number), createdAt: b.createdAt.toISOString() })) };
  });

  r.post('/blocks', { schema: { tags: ['spam'], body: BlockZ } }, async (req, reply) => {
    const userId = req.currentUser.id;
    await prisma.block.upsert({ where: { userId_number: { userId, number: req.body.number } }, update: {}, create: { userId, number: req.body.number } });
    return reply.code(204).send();
  });

  r.delete('/blocks/:number', { schema: { tags: ['spam'], params: z.object({ number: PhoneZ }) } }, async (req, reply) => {
    await prisma.block.deleteMany({ where: { userId: req.currentUser.id, number: req.params.number } });
    return reply.code(204).send();
  });
}
