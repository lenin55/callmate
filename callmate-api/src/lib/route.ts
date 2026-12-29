import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';

/** Typed router for a module (zod schemas validate requests and responses). */
export const typed = (app: FastifyInstance) => app.withTypeProvider<ZodTypeProvider>();

export const IdParamsZ = z.object({ id: z.string().min(1) });

/** Offset cursor for admin lists: the cursor is the next offset, as a string. */
export function pageArgs(cursor: string | undefined, limit = 25) {
  const skip = Math.max(0, Number.parseInt(cursor ?? '0', 10) || 0);
  return { skip, take: limit, next: (got: number, total: number) => (skip + got < total ? String(skip + got) : null) };
}
