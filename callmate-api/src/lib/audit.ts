import type { Prisma, PrismaClient } from '@prisma/client';
import { maskPhone } from '@callmate/shared';

export interface AuditActor { type: 'admin' | 'user' | 'system'; id: string | null; label: string }

export const SYSTEM_ACTOR: AuditActor = { type: 'system', id: null, label: 'System' };

/** Append-only audit trail for sensitive actions (confirmations, transcript access, config, deletions). */
export async function audit(
  db: PrismaClient | Prisma.TransactionClient,
  actor: AuditActor,
  action: string,
  opts: { targetType?: string; targetId?: string; reason?: string; meta?: Prisma.InputJsonObject } = {},
): Promise<void> {
  await db.auditLog.create({
    data: {
      actorType: actor.type, actorId: actor.id, actorLabel: actor.label, action,
      targetType: opts.targetType ?? null, targetId: opts.targetId ?? null, reason: opts.reason ?? null, meta: opts.meta,
    },
  });
}

export const userActor = (u: { id: string; phone: string | null; email?: string | null }): AuditActor => ({
  type: 'user',
  id: u.id,
  label: `User ${u.phone ? maskPhone(u.phone) : (u.email ?? u.id)}`,
});
export const adminActor = (a: { id: string; email: string }): AuditActor => ({ type: 'admin', id: a.id, label: a.email });
