import type { FastifyInstance } from 'fastify';
import { AdminAuthResZ, AdminLoginZ, AdminPasswordChangeZ, AdminZ } from '@callmate/shared';
import { adminActor, audit } from '../../lib/audit';
import { AppError } from '../../lib/errors';
import { hashPassword, verifyPassword } from '../../lib/password';
import { typed } from '../../lib/route';
import { adminCallRoutes } from './calls';
import { adminConfigRoutes } from './config';
import { adminMetricsRoutes } from './metrics';
import { adminSolopreneurRoutes } from './solopreneur';
import { adminSpamRoutes } from './spam';
import { adminUserRoutes } from './users';

const adminDto = (a: { id: string; email: string; name: string; role: 'ADMIN' | 'SUPPORT' }) => ({ id: a.id, email: a.email, name: a.name, role: a.role });

export async function adminRoutes(app: FastifyInstance) {
  const r = typed(app);
  const { prisma } = app.ctx;

  r.post('/auth/login', {
    schema: { tags: ['admin'], body: AdminLoginZ, response: { 200: AdminAuthResZ } },
    config: { rateLimit: { max: 10, timeWindow: '1 minute', keyGenerator: req => `admin-login:${(req.body as { email?: string } | undefined)?.email ?? req.ip}` } },
  }, async req => {
    const identifier = req.body.email.trim().toLowerCase();
    const admin = (await prisma.admin.findUnique({ where: { email: identifier } }))
      ?? (identifier === 'admin' ? await prisma.admin.findUnique({ where: { email: 'admin@callmate.local' } }) : null);
    if (!admin || !(await verifyPassword(req.body.password, admin.passwordHash))) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Username or password is wrong');
    }
    return { token: app.signAdminToken(admin), admin: adminDto(admin) };
  });

  await app.register(async authed => {
    authed.addHook('preHandler', app.requireAdmin);
    typed(authed).get('/me', { schema: { tags: ['admin'], response: { 200: AdminZ } } }, async req => adminDto(req.currentAdmin));

    // Any admin (ADMIN or SUPPORT) can change their own password. Earlier tokens stop working; the caller
    // gets a fresh token so this session carries on. A wrong current password is a 400, not a 401, so the
    // console doesn't treat it as an expired session.
    typed(authed).post('/me/password', {
      schema: { tags: ['admin'], body: AdminPasswordChangeZ, response: { 200: AdminAuthResZ } },
      config: { rateLimit: { max: 5, timeWindow: '1 minute', keyGenerator: req => `admin-password:${req.currentAdmin?.id ?? req.ip}` } },
    }, async req => {
      const me = req.currentAdmin;
      if (!(await verifyPassword(req.body.currentPassword, me.passwordHash))) {
        throw new AppError(400, 'INVALID_PASSWORD', 'Your current password is wrong');
      }
      if (req.body.newPassword.toLowerCase() === me.email.toLowerCase()) {
        throw new AppError(400, 'WEAK_PASSWORD', 'Don’t use your email as your password');
      }
      const updated = await prisma.admin.update({
        where: { id: me.id },
        data: { passwordHash: await hashPassword(req.body.newPassword), passwordChangedAt: new Date() },
      });
      await audit(prisma, adminActor(me), 'admin.password.changed', { targetType: 'admin', targetId: me.id });
      return { token: app.signAdminToken(updated), admin: adminDto(updated) };
    });

    for (const routes of [adminMetricsRoutes, adminUserRoutes, adminCallRoutes, adminSpamRoutes, adminConfigRoutes, adminSolopreneurRoutes]) await authed.register(routes);
  });
}
