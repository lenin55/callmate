import type { Admin, User } from '@prisma/client';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import jwt from '@fastify/jwt';
import { AppError } from '../lib/errors';

declare module '@fastify/jwt' {
  interface FastifyJWT {
    namespaces: 'user' | 'admin';
  }
}

declare module 'fastify' {
  interface FastifyRequest {
    currentUser: User;
    currentAdmin: Admin;
  }
  interface FastifyInstance {
    /** preHandler: requires a valid app (user) token; 403 SUSPENDED for suspended accounts. */
    requireUser: (req: FastifyRequest) => Promise<void>;
    /** preHandler: requires a valid admin token. */
    requireAdmin: (req: FastifyRequest) => Promise<void>;
    /** preHandler factory: requires an admin with this role (ADMIN can do everything SUPPORT can). */
    requireAdminRole: (role: 'ADMIN') => (req: FastifyRequest) => Promise<void>;
    signUserToken: (userId: string) => string;
    /** `passwordChangedAt` binds the token to the admin's current password (see requireAdmin). */
    signAdminToken: (admin: { id: string; passwordChangedAt: Date | null }) => string;
  }
}

const USER_AUD = 'callmate-app';
const ADMIN_AUD = 'admin';
/** Avoid a write on every request: lastActiveAt is refreshed at most this often. */
const ACTIVE_THROTTLE_MS = 5 * 60_000;

const unauthorized = () => new AppError(401, 'UNAUTHORIZED', 'Sign in again to continue');

/** Bearer header, or `?token=` on WebSocket upgrades (browsers can't set headers on a WebSocket). */
function bearer(req: FastifyRequest): string | undefined {
  const h = req.headers.authorization;
  if (h?.startsWith('Bearer ')) return h.slice(7);
  return req.ws ? (req.query as { token?: string } | undefined)?.token : undefined;
}

/**
 * Two independent JWT namespaces: app users and admins have separate secrets and audiences, so a user
 * token can never be replayed against `/admin/v1`.
 */
export async function setupAuth(app: FastifyInstance): Promise<void> {
  const { config, prisma } = app.ctx;
  await app.register(jwt, { secret: config.JWT_SECRET, namespace: 'user', sign: { aud: USER_AUD, expiresIn: '30d' }, verify: { allowedAud: USER_AUD } });
  await app.register(jwt, { secret: config.ADMIN_JWT_SECRET, namespace: 'admin', sign: { aud: ADMIN_AUD, expiresIn: '12h' }, verify: { allowedAud: ADMIN_AUD } });

  app.decorateRequest('currentUser', null as unknown as User);
  app.decorateRequest('currentAdmin', null as unknown as Admin);

  app.decorate('signUserToken', (userId: string) => app.jwt.user.sign({ sub: userId, role: 'user' }));
  app.decorate('signAdminToken', (admin: { id: string; passwordChangedAt: Date | null }) =>
    app.jwt.admin.sign({ sub: admin.id, role: 'admin', pwd: admin.passwordChangedAt?.getTime() ?? 0 }));

  const userFromToken = async (token: string | undefined): Promise<User> => {
    if (!token) throw unauthorized();
    let sub: string;
    try {
      sub = app.jwt.user.verify<{ sub: string }>(token).sub;
    } catch {
      throw unauthorized();
    }
    const user = await prisma.user.findUnique({ where: { id: sub } });
    if (!user) throw unauthorized();
    if (user.suspended) throw new AppError(403, 'SUSPENDED', 'This account is suspended. Contact support.');
    if (!user.lastActiveAt || Date.now() - user.lastActiveAt.getTime() > ACTIVE_THROTTLE_MS) {
      await prisma.user.update({ where: { id: user.id }, data: { lastActiveAt: new Date() } });
    }
    return user;
  };
  app.decorate('requireUser', async (req: FastifyRequest) => {
    req.currentUser = await userFromToken(bearer(req));
  });

  app.decorate('requireAdmin', async (req: FastifyRequest) => {
    const token = bearer(req);
    if (!token) throw unauthorized();
    let claims: { sub: string; pwd?: number };
    try {
      claims = app.jwt.admin.verify<{ sub: string; pwd?: number }>(token);
    } catch {
      throw unauthorized();
    }
    const admin = await prisma.admin.findUnique({ where: { id: claims.sub } });
    if (!admin) throw unauthorized();
    // Tokens carry the password-change stamp they were issued under, so changing the password signs out every older token.
    if ((claims.pwd ?? 0) !== (admin.passwordChangedAt?.getTime() ?? 0)) throw unauthorized();
    req.currentAdmin = admin;
  });

  app.decorate('requireAdminRole', (role: 'ADMIN') => async (req: FastifyRequest) => {
    if (req.currentAdmin?.role !== role) throw new AppError(403, 'FORBIDDEN', 'Your admin role cannot do this');
  });
}
