import type { FastifyInstance } from 'fastify';
import { HomeResZ } from '@callmate/shared';
import { callSummaryDto } from '../../lib/dto';
import { typed } from '../../lib/route';
import { istDayStart } from '../../lib/time';

export async function homeRoutes(app: FastifyInstance) {
  const r = typed(app);
  const { prisma } = app.ctx;

  r.get('/home', { schema: { tags: ['home'], response: { 200: HomeResZ } } }, async req => {
    const userId = req.currentUser.id;
    const since = { gte: istDayStart() };
    const [today, blockedToday] = await Promise.all([
      prisma.call.findMany({ where: { userId, startedAt: since }, orderBy: { startedAt: 'desc' } }),
      prisma.spamBlockEvent.count({ where: { userId, createdAt: since } }),
    ]);
    const screenedCalls = today.filter(c => c.kind === 'in').length;
    // Every blocked spam call has a SpamBlockEvent (silent blocks and ones the assistant handled).
    return {
      greetingName: req.currentUser.displayName,
      stats: {
        screenedToday: screenedCalls + blockedToday,
        spamBlockedToday: blockedToday,
        madeToday: today.filter(c => c.kind === 'out' && c.answered).length,
      },
      today: today.map(callSummaryDto),
    };
  });
}
