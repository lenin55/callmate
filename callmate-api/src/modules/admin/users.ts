import type { FastifyInstance } from 'fastify';
import type { Admin, Prisma, User } from '@prisma/client';
import { z } from 'zod';
import {
  AdminPlanUpdateZ, AdminScreeningNumberZ, AdminUserZ, PageZ, PLAN_BY_ID, ScreeningZ, SettingsZ, SimulateIncomingZ, maskPhone,
  type BillingCycle, type PlanId,
} from '@callmate/shared';
import { adminActor, audit } from '../../lib/audit';
import { settingsDto } from '../../lib/dto';
import { conflict, notFound } from '../../lib/errors';
import { IdParamsZ, pageArgs, typed } from '../../lib/route';
import { startScreening } from '../screening/service';

const ReasonZ = z.object({ reason: z.string().trim().min(3).max(300) });
const AdminUserDetailZ = AdminUserZ.extend({ settings: SettingsZ });

/**
 * Support staff only ever see the masked number; full contact details are for ADMIN-role staff, who
 * need them to reach a user about their account. Either way the number never leaves this response.
 */
const adminUserDto = (u: User & { _count: { calls: number } }, viewer: Pick<Admin, 'role'>) => {
  const reveal = viewer.role === 'ADMIN';
  return {
    id: u.id,
    phone: reveal ? u.phone : null,
    phoneMasked: u.phone ? maskPhone(u.phone) : (u.email ?? 'Google account'),
    email: reveal ? u.email : null,
    authProvider: u.authProvider,
    displayName: u.displayName, region: u.region as 'IN', onboarded: u.onboarded,
    suspended: u.suspended, calls: u._count.calls,
    planId: (u.planId in PLAN_BY_ID ? u.planId : 'starter') as PlanId,
    billingCycle: (u.billingCycle === 'annual' ? 'annual' : 'monthly') as BillingCycle,
    topUpMinutes: u.topUpMinutes,
    screeningNumber: u.screeningNumber,
    screeningAgentId: u.screeningAgentId,
    planUpdatedAt: u.planUpdatedAt.toISOString(),
    createdAt: u.createdAt.toISOString(), lastActiveAt: u.lastActiveAt?.toISOString() ?? null,
  };
};

export async function adminUserRoutes(app: FastifyInstance) {
  const r = typed(app);
  const ctx = app.ctx;
  const { prisma, userEvents } = ctx;
  const withCount = { _count: { select: { calls: true } } } as const;

  const findUser = async (id: string) => {
    const u = await prisma.user.findUnique({ where: { id }, include: withCount });
    if (!u) throw notFound('User');
    return u;
  };

  r.get('/users', { schema: { tags: ['admin'], querystring: z.object({ q: z.string().optional(), cursor: z.string().optional() }), response: { 200: PageZ(AdminUserZ) } } }, async req => {
    const q = req.query.q?.trim();
    const digits = q?.replace(/\D/g, '');
    const where: Prisma.UserWhereInput = q
      ? {
          OR: [
            { displayName: { contains: q, mode: 'insensitive' } },
            { email: { contains: q, mode: 'insensitive' } },
            ...(digits && digits.length >= 3 ? [{ phone: { contains: digits } }] : []),
          ],
        }
      : {};
    const page = pageArgs(req.query.cursor);
    const [items, total] = await Promise.all([
      prisma.user.findMany({ where, include: withCount, orderBy: { createdAt: 'desc' }, skip: page.skip, take: page.take }),
      prisma.user.count({ where }),
    ]);
    return { items: items.map(u => adminUserDto(u, req.currentAdmin)), total, nextCursor: page.next(items.length, total) };
  });

  r.get('/users/:id', { schema: { tags: ['admin'], params: IdParamsZ, response: { 200: AdminUserDetailZ } } }, async req => {
    const u = await findUser(req.params.id);
    const settings = await prisma.settings.findUniqueOrThrow({ where: { userId: u.id } });
    return { ...adminUserDto(u, req.currentAdmin), settings: settingsDto(settings) };
  });

  /**
   * Gives a user the Callmate number their incoming calls arrive on. Bolna asks us who a call is for
   * before its agent speaks, and this is the answer, so it takes effect on the next call.
   */
  r.post('/users/:id/screening-number', {
    schema: { tags: ['admin'], params: IdParamsZ, body: AdminScreeningNumberZ, response: { 200: AdminUserZ } },
    preHandler: app.requireAdminRole('ADMIN'),
  }, async req => {
    const before = await findUser(req.params.id);
    const { number, agentId, reason } = req.body;
    const taken = number ? await prisma.user.findUnique({ where: { screeningNumber: number } }) : null;
    if (taken && taken.id !== before.id) throw conflict('NUMBER_TAKEN', `${maskPhone(number!)} already answers for another user`);
    const after = await prisma.user.update({
      where: { id: before.id },
      data: { screeningNumber: number, screeningAgentId: number ? agentId : null },
      include: withCount,
    });
    await audit(prisma, adminActor(req.currentAdmin), 'user.screeningNumber.changed', {
      targetType: 'user',
      targetId: before.id,
      reason,
      // The numbers themselves stay out of the audit trail; whether one is set is enough to follow.
      meta: { from: { hadNumber: Boolean(before.screeningNumber) }, to: { hasNumber: Boolean(number), agentId: after.screeningAgentId } },
    });
    return adminUserDto(after, req.currentAdmin);
  });

  r.post('/users/:id/plan', {
    schema: { tags: ['admin'], params: IdParamsZ, body: AdminPlanUpdateZ, response: { 200: AdminUserZ } },
    preHandler: app.requireAdminRole('ADMIN'),
  }, async req => {
    const before = await findUser(req.params.id);
    const { planId, billingCycle, topUpMinutes, reason } = req.body;
    const def = PLAN_BY_ID[planId];
    await prisma.$transaction([
      prisma.user.update({
        where: { id: before.id },
        data: {
          planId, billingCycle, planUpdatedAt: new Date(),
          ...(topUpMinutes !== undefined ? { topUpMinutes } : {}),
        },
      }),
      // Match POST /v1/me/plan: the paid tiers unlock the 90-day archive and call audio.
      ...(def.maxRetentionDays === 90
        ? [prisma.settings.update({ where: { userId: before.id }, data: { retentionDays: 90, keepAudio: true } })]
        : []),
    ]);
    await audit(prisma, adminActor(req.currentAdmin), 'user.plan.changed', {
      targetType: 'user',
      targetId: before.id,
      reason,
      meta: {
        from: { planId: before.planId, billingCycle: before.billingCycle, topUpMinutes: before.topUpMinutes },
        to: { planId, billingCycle, ...(topUpMinutes !== undefined ? { topUpMinutes } : {}) },
      },
    });
    // Nudges the app to refetch /v1/me so the new tier shows up without a restart.
    userEvents.publish(before.id, { type: 'settings.changed' });
    return adminUserDto(await findUser(before.id), req.currentAdmin);
  });

  for (const action of ['suspend', 'unsuspend'] as const) {
    r.post(`/users/:id/${action}`, {
      schema: { tags: ['admin'], params: IdParamsZ, body: ReasonZ, response: { 200: AdminUserZ } },
      preHandler: app.requireAdminRole('ADMIN'),
    }, async req => {
      await findUser(req.params.id);
      const suspended = action === 'suspend';
      await prisma.user.update({ where: { id: req.params.id }, data: { suspended, suspendedReason: suspended ? req.body.reason : null } });
      if (suspended) ctx.live.abortUser(req.params.id);
      await audit(prisma, adminActor(req.currentAdmin), suspended ? 'user.suspended' : 'user.unsuspended', { targetType: 'user', targetId: req.params.id, reason: req.body.reason });
      return adminUserDto(await findUser(req.params.id), req.currentAdmin);
    });
  }

  r.post('/users/:id/simulate-incoming', { schema: { tags: ['admin'], params: IdParamsZ, body: SimulateIncomingZ, response: { 200: ScreeningZ } } }, async req => {
    const user = await findUser(req.params.id);
    const screening = await startScreening(ctx, user, req.body.kind, req.body.language, req.body.contactId);
    await audit(prisma, adminActor(req.currentAdmin), 'screening.simulated', { targetType: 'user', targetId: user.id, meta: { kind: req.body.kind, ...(req.body.language ? { language: req.body.language } : {}), screeningId: screening.id } });
    return screening;
  });
}
