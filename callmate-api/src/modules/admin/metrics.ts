import type { FastifyInstance } from 'fastify';
import { AVAILABILITY_MODES, AdminMetricsZ, LANG_IDS, type AvailabilityMode, type LangId } from '@callmate/shared';
import { typed } from '../../lib/route';
import { DAY_MS, istDateKey, istDayStart } from '../../lib/time';

export async function adminMetricsRoutes(app: FastifyInstance) {
  const { prisma } = app.ctx;

  typed(app).get('/metrics', { schema: { tags: ['admin'], response: { 200: AdminMetricsZ } } }, async () => {
    const now = new Date();
    const today = istDayStart(now);
    const from14 = new Date(today.getTime() - 13 * DAY_MS);
    const [
      users, onboarded, activeToday, new7d, callsToday, byKind, avg, confirmed, completed, cancelled,
      numbers, pendingReports, blocks, recent, byLang,
      settingsAvail, contactCats, vipContacts, memCounts, cbCounts, bpActive, bpFlagged, playbooksActive,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { onboarded: true } }),
      prisma.user.count({ where: { lastActiveAt: { gte: today } } }),
      prisma.user.count({ where: { createdAt: { gte: new Date(Date.now() - 7 * DAY_MS) } } }),
      prisma.call.count({ where: { startedAt: { gte: today } } }),
      prisma.call.groupBy({ by: ['kind'], where: { startedAt: { gte: today } }, _count: { _all: true } }),
      prisma.call.aggregate({ _avg: { durationSec: true } }),
      prisma.callTask.count({ where: { confirmedAt: { not: null } } }),
      prisma.callTask.count({ where: { status: 'COMPLETED' } }),
      prisma.callTask.count({ where: { status: 'CANCELLED' } }),
      prisma.spamNumber.count({ where: { status: 'ACTIVE' } }),
      prisma.spamReport.count({ where: { status: 'PENDING' } }),
      prisma.spamBlockEvent.count(),
      prisma.call.findMany({ where: { startedAt: { gte: from14 } }, select: { startedAt: true, kind: true } }),
      prisma.call.groupBy({ by: ['language'], _count: { _all: true } }),
      prisma.settings.findMany({ select: { availabilityMode: true, availabilityUntil: true } }),
      prisma.savedContact.groupBy({ by: ['category'], _count: { _all: true } }),
      prisma.savedContact.count({ where: { OR: [{ vipBypass: true }, { category: 'VIP' }] } }),
      prisma.contactMemory.groupBy({ by: ['status'], _count: { _all: true } }),
      prisma.callback.groupBy({ by: ['status'], _count: { _all: true } }),
      prisma.businessProfile.count({ where: { enabled: true, moderationStatus: { not: 'DISABLED' } } }),
      prisma.businessProfile.count({ where: { moderationStatus: 'FLAGGED' } }),
      prisma.playbook.count({ where: { active: true } }),
    ]);

    const kind = (k: string) => byKind.find(g => g.kind === k)?._count._all ?? 0;
    const daily = Array.from({ length: 14 }, (_, i) => ({ date: istDateKey(new Date(from14.getTime() + i * DAY_MS)), out: 0, in: 0, spam: 0 }));
    for (const c of recent) {
      const day = daily[Math.floor((c.startedAt.getTime() - from14.getTime()) / DAY_MS)];
      if (day && (c.kind === 'out' || c.kind === 'in' || c.kind === 'spam')) day[c.kind]++;
    }

    const availMap = new Map<AvailabilityMode, number>(AVAILABILITY_MODES.map(m => [m, 0]));
    for (const s of settingsAvail) {
      const expired = s.availabilityUntil && s.availabilityUntil <= now;
      const mode = (expired ? 'AVAILABLE' : s.availabilityMode) as AvailabilityMode;
      availMap.set(mode, (availMap.get(mode) ?? 0) + 1);
    }

    const catCount = (c: string) => contactCats.find(x => x.category === c)?._count._all ?? 0;
    const memCount = (s: string) => memCounts.find(x => x.status === s)?._count._all ?? 0;
    const cbCount = (s: string) => cbCounts.find(x => x.status === s)?._count._all ?? 0;
    const totalContacts = contactCats.reduce((acc, x) => acc + x._count._all, 0);
    const callbacksTotal = cbCounts.reduce((acc, x) => acc + x._count._all, 0);

    return {
      users: { total: users, onboarded, activeToday, new7d },
      calls: { today: callsToday, out: kind('out'), in: kind('in'), spam: kind('spam'), avgDurationSec: Math.round(avg._avg.durationSec ?? 0) },
      tasks: { confirmed, completed, cancelled, successRate: confirmed ? Math.round((completed / confirmed) * 100) / 100 : 0 },
      spam: { numbers, pendingReports, blocks },
      daily,
      languages: byLang
        .filter(g => (LANG_IDS as readonly string[]).includes(g.language))
        .map(g => ({ language: g.language as LangId, calls: g._count._all }))
        .sort((a, b) => b.calls - a.calls),
      availability: AVAILABILITY_MODES.map(mode => ({ mode, count: availMap.get(mode) ?? 0 })),
      solopreneur: {
        totalContacts,
        vipContacts,
        contactsByCategory: {
          CLIENT: catCount('CLIENT'),
          LEAD: catCount('LEAD'),
          VENDOR: catCount('VENDOR'),
          VIP: catCount('VIP'),
          TEAM: catCount('TEAM'),
          PERSONAL: catCount('PERSONAL'),
        },
        memoriesSaved: memCount('SAVED'),
        memoriesSuggested: memCount('SUGGESTED'),
        memoriesDismissed: memCount('DISMISSED'),
        callbacksTotal,
        callbacksSuggested: cbCount('SUGGESTED'),
        callbacksScheduled: cbCount('SCHEDULED'),
        callbacksCompleted: cbCount('COMPLETED'),
        callbacksMissed: cbCount('MISSED'),
        businessProfilesActive: bpActive,
        businessProfilesFlagged: bpFlagged,
        playbooksActive,
      },
    };
  });
}
