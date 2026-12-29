import type { FastifyError, FastifyInstance } from 'fastify';
import { hasZodFastifySchemaValidationErrors, isResponseSerializationError } from 'fastify-type-provider-zod';
import { ZodError } from 'zod';
import { AppError } from '../lib/errors';

const body = (code: string, message: string, details?: unknown) => ({ error: { code, message, ...(details === undefined ? {} : { details }) } });

/** Renders every failure as the shared `ApiErrorZ` shape. */
export function setupErrors(app: FastifyInstance): void {
  app.setErrorHandler((err: FastifyError, req, reply) => {
    if (err instanceof AppError) return reply.code(err.status).send(body(err.code, err.message, err.details));
    if (hasZodFastifySchemaValidationErrors(err)) {
      return reply.code(400).send(body('VALIDATION', 'Request is invalid', err.validation.map(v => ({ path: v.instancePath, message: v.message }))));
    }
    if (err instanceof ZodError) {
      return reply.code(400).send(body('VALIDATION', 'Request is invalid', err.issues.map(i => ({ path: i.path.join('.'), message: i.message }))));
    }
    if (isResponseSerializationError(err)) {
      req.log.error({ err, issues: err.cause?.issues }, 'response did not match the contract');
      return reply.code(500).send(body('INTERNAL', 'Response did not match the API contract'));
    }
    if (err.statusCode === 429) return reply.code(429).send(body('RATE_LIMITED', 'Too many requests, try again shortly'));
    if (err.statusCode && err.statusCode < 500) return reply.code(err.statusCode).send(body(err.code ?? 'BAD_REQUEST', err.message));
    req.log.error({ err }, 'unhandled error');
    return reply.code(500).send(body('INTERNAL', 'Something went wrong'));
  });
  app.setNotFoundHandler((req, reply) => reply.code(404).send(body('NOT_FOUND', `No route for ${req.method} ${req.url.split('?')[0]}`)));
}
