import type { PrismaClient } from '@prisma/client';
import { AppError } from '../lib/errors';
import { isBlockedDialNumber } from '../lib/dial-safety';
import type { TelephonyProvider, TelephonySession } from './types';

/**
 * Defence in depth around `TelephonyProvider.dial()`. Whatever calls it, the task row must say the user
 * confirmed this exact call (status CONFIRMED with confirmedAt set, same number), and the number must be
 * dialable. Only `POST /v1/tasks/:id/confirm` reaches this.
 */
export class GuardedTelephony implements TelephonyProvider {
  readonly name: string;

  constructor(private readonly inner: TelephonyProvider, private readonly prisma: PrismaClient) {
    this.name = inner.name;
  }

  async dial(req: { to: string; taskId: string }): Promise<TelephonySession> {
    const task = await this.prisma.callTask.findUnique({ where: { id: req.taskId }, include: { contact: true } });
    if (!task || task.status !== 'CONFIRMED' || !task.confirmedAt) {
      throw new AppError(409, 'TASK_NOT_CONFIRMED', 'This call has not been confirmed by the user');
    }
    if (task.contact.phone !== req.to) throw new AppError(409, 'TASK_NOT_CONFIRMED', 'Number does not match the confirmed call');
    if (isBlockedDialNumber(req.to)) throw new AppError(400, 'BLOCKED_NUMBER', 'Callmate never dials emergency or short codes');
    if (await this.prisma.optOut.findUnique({ where: { number: req.to } })) {
      throw new AppError(403, 'RECIPIENT_OPTED_OUT', 'This recipient asked not to be called again');
    }
    return this.inner.dial(req);
  }

  hangup(sessionId: string) { return this.inner.hangup(sessionId); }
  async instruct(sessionId: string, text: string) { await this.inner.instruct?.(sessionId, text); }
  bridgeUser(sessionId: string) { return this.inner.bridgeUser(sessionId); }
}
