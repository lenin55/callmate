import type { FastifyInstance } from 'fastify';
import type { SpamNumber, SpamReport } from '@prisma/client';
import { z } from 'zod';
import { PageZ, ReportModerateZ, SPAM_CATEGORY_LABEL, SpamNumberUpsertZ, SpamNumberZ, SpamReportAdminZ, maskPhone } from '@callmate/shared';
import { adminActor, audit } from '../../lib/audit';
import { conflict, notFound } from '../../lib/errors';
import { IdParamsZ, pageArgs, typed } from '../../lib/route';

type Category = keyof typeof SPAM_CATEGORY_LABEL;

const numberDto = (n: SpamNumber) => ({ id: n.id, number: n.number, category: n.category as Category, label: n.label, reports: n.reports, status: n.status, updatedAt: n.updatedAt.toISOString() });
const reportDto = (r: SpamReport) => ({ id: r.id, number: r.number, category: r.category as Category, note: r.note, userId: r.userId, status: r.status, createdAt: r.createdAt.toISOString() });

/** SpamNumberUpsertZ.partial() without the status default (zod 4 applies defaults inside partial()). */
const SpamNumberPatchZ = SpamNumberUpsertZ.partial().extend({ status: z.enum(['ACTIVE', 'DISPUTED', 'CLEARED']).optional() });

export async function adminSpamRoutes(app: FastifyInstance) {
  const r = typed(app);
  const { prisma } = app.ctx;
  const adminOnly = { preHandler: app.requireAdminRole('ADMIN') };

  r.get('/spam/numbers', { schema: { tags: ['admin'], querystring: z.object({ q: z.string().optional(), cursor: z.string().optional() }), response: { 200: PageZ(SpamNumberZ) } } }, async req => {
    const q = req.query.q?.trim();
    const where = q ? { OR: [{ number: { contains: q.replace(/[^\d+]/g, '') || q } }, { label: { contains: q, mode: 'insensitive' as const } }] } : {};
    const page = pageArgs(req.query.cursor);
    const [items, total] = await Promise.all([
      prisma.spamNumber.findMany({ where, orderBy: { reports: 'desc' }, skip: page.skip, take: page.take }),
      prisma.spamNumber.count({ where }),
    ]);
    return { items: items.map(numberDto), total, nextCursor: page.next(items.length, total) };
  });

  r.post('/spam/numbers', { ...adminOnly, schema: { tags: ['admin'], body: SpamNumberUpsertZ, response: { 200: SpamNumberZ } } }, async req => {
    const { number, ...rest } = req.body;
    const row = await prisma.spamNumber.upsert({ where: { number }, update: rest, create: { number, ...rest } });
    await audit(prisma, adminActor(req.currentAdmin), 'spam.number.upserted', { targetType: 'spamNumber', targetId: row.id, meta: { number: maskPhone(number), ...rest } });
    return numberDto(row);
  });

  r.patch('/spam/numbers/:id', { ...adminOnly, schema: { tags: ['admin'], params: IdParamsZ, body: SpamNumberPatchZ, response: { 200: SpamNumberZ } } }, async req => {
    if (!(await prisma.spamNumber.findUnique({ where: { id: req.params.id } }))) throw notFound('Spam number');
    const row = await prisma.spamNumber.update({ where: { id: req.params.id }, data: req.body });
    await audit(prisma, adminActor(req.currentAdmin), 'spam.number.updated', { targetType: 'spamNumber', targetId: row.id, meta: { ...req.body, ...(req.body.number ? { number: maskPhone(req.body.number) } : {}) } });
    return numberDto(row);
  });

  r.delete('/spam/numbers/:id', { ...adminOnly, schema: { tags: ['admin'], params: IdParamsZ } }, async (req, reply) => {
    const row = await prisma.spamNumber.findUnique({ where: { id: req.params.id } });
    if (!row) throw notFound('Spam number');
    await prisma.spamNumber.delete({ where: { id: row.id } });
    await audit(prisma, adminActor(req.currentAdmin), 'spam.number.deleted', { targetType: 'spamNumber', targetId: row.id, meta: { number: maskPhone(row.number) } });
    return reply.code(204).send();
  });

  r.get('/spam/reports', {
    schema: { tags: ['admin'], querystring: z.object({ status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).default('PENDING'), cursor: z.string().optional() }), response: { 200: PageZ(SpamReportAdminZ) } },
  }, async req => {
    const where = { status: req.query.status };
    const page = pageArgs(req.query.cursor);
    const [items, total] = await Promise.all([
      prisma.spamReport.findMany({ where, orderBy: { createdAt: 'desc' }, skip: page.skip, take: page.take }),
      prisma.spamReport.count({ where }),
    ]);
    return { items: items.map(reportDto), total, nextCursor: page.next(items.length, total) };
  });

  /** Approving adds the number to the registry, or counts one more report against it. */
  r.post('/spam/reports/:id/moderate', { ...adminOnly, schema: { tags: ['admin'], params: IdParamsZ, body: ReportModerateZ, response: { 200: SpamReportAdminZ } } }, async req => {
    const report = await prisma.spamReport.findUnique({ where: { id: req.params.id } });
    if (!report) throw notFound('Report');
    if (report.status !== 'PENDING') throw conflict('ALREADY_MODERATED', 'This report was already moderated');
    const updated = await prisma.$transaction(async tx => {
      if (req.body.status === 'APPROVED') {
        await tx.spamNumber.upsert({
          where: { number: report.number },
          update: { reports: { increment: 1 } },
          create: { number: report.number, category: report.category, label: SPAM_CATEGORY_LABEL[report.category as Category] ?? 'Other', reports: 1 },
        });
      }
      return tx.spamReport.update({ where: { id: report.id }, data: { status: req.body.status, moderatedAt: new Date(), moderatedBy: req.currentAdmin.email } });
    });
    await audit(prisma, adminActor(req.currentAdmin), 'spam.report.moderated', { targetType: 'spamReport', targetId: report.id, meta: { status: req.body.status, number: maskPhone(report.number) } });
    return reportDto(updated);
  });
}
