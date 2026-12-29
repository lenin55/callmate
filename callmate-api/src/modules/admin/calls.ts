import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AdminCallZ, PageZ, TranscriptAccessZ, TranscriptResZ, maskPhone, type CallKind, type LangId } from '@callmate/shared';
import { adminActor, audit } from '../../lib/audit';
import { notFound } from '../../lib/errors';
import { IdParamsZ, pageArgs, typed } from '../../lib/route';
import { loadTranscript } from '../calls/service';

export async function adminCallRoutes(app: FastifyInstance) {
  const r = typed(app);
  const { prisma } = app.ctx;

  /** Metadata only: never transcript text, numbers masked. */
  r.get('/calls', {
    schema: { tags: ['admin'], querystring: z.object({ kind: z.enum(['all', 'out', 'in', 'spam']).default('all'), cursor: z.string().optional() }), response: { 200: PageZ(AdminCallZ) } },
  }, async req => {
    const where = req.query.kind === 'all' ? {} : { kind: req.query.kind };
    const page = pageArgs(req.query.cursor);
    const [rows, total] = await Promise.all([
      prisma.call.findMany({
        where, orderBy: { startedAt: 'desc' }, skip: page.skip, take: page.take,
        include: { user: { select: { displayName: true } }, _count: { select: { transcript: true } } },
      }),
      prisma.call.count({ where }),
    ]);
    const now = new Date();
    return {
      items: rows.map(c => ({
        id: c.id, userId: c.userId, userName: c.user.displayName, kind: c.kind as CallKind, numberMasked: maskPhone(c.number),
        language: c.language as LangId, startedAt: c.startedAt.toISOString(), durationSec: c.durationSec,
        feedback: (c.feedback ?? null) as 'up' | 'down' | null, hasTranscript: c._count.transcript > 0 && !(c.transcriptExpiresAt && c.transcriptExpiresAt < now),
        hasAudio: c.hasAudio && !(c.audioExpiresAt && c.audioExpiresAt < now),
      })),
      total, nextCursor: page.next(rows.length, total),
    };
  });

  /** Reading a user's transcript is explicit, reasoned and audited. */
  r.post('/calls/:id/transcript-access', { schema: { tags: ['admin'], params: IdParamsZ, body: TranscriptAccessZ, response: { 200: TranscriptResZ } } }, async req => {
    const call = await prisma.call.findUnique({ where: { id: req.params.id } });
    if (!call) throw notFound('Call');
    await audit(prisma, adminActor(req.currentAdmin), 'transcript.viewed', { targetType: 'call', targetId: call.id, reason: req.body.reason, meta: { userId: call.userId } });
    return loadTranscript(prisma, call);
  });
}
