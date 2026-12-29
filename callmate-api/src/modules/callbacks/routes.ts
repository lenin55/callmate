import type { FastifyInstance } from 'fastify';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import {
  CallbackConfirmZ, CallbackCreateZ, CallbackListResZ, CallbackPreviewResZ, CallbackPreviewZ,
  CallbackRescheduleZ, CallbackStatusZ, CallbackTriggerResZ, CallbackTriggerZ, CallbackZ,
} from '@callmate/shared';
import { callbackDto } from '../../lib/dto';
import { IdParamsZ, typed } from '../../lib/route';
import { loadSettings } from '../me/service';
import {
  buildCallbackPlan, cancelCallback, confirmCallback, createCallback, rescheduleCallback, triggerCallbackNow,
} from './service';

export async function callbackRoutes(app: FastifyInstance) {
  const r = typed(app);
  const ctx = app.ctx;
  const { prisma } = ctx;

  r.get('/callbacks', {
    schema: {
      tags: ['callbacks'],
      querystring: z.object({
        status: CallbackStatusZ.optional(),
        contactId: z.string().optional(),
        sourceCallId: z.string().optional(),
      }),
      response: { 200: CallbackListResZ },
    },
  }, async req => {
    const userId = req.currentUser.id;
    const base: Prisma.CallbackWhereInput = {
      userId,
      ...(req.query.contactId ? { contactId: req.query.contactId } : {}),
      ...(req.query.sourceCallId ? { sourceCallId: req.query.sourceCallId } : {}),
    };
    const [rows, grouped] = await Promise.all([
      prisma.callback.findMany({
        where: { ...base, ...(req.query.status ? { status: req.query.status } : {}) },
        orderBy: [{ scheduledFor: 'asc' }, { createdAt: 'desc' }],
      }),
      prisma.callback.groupBy({ by: ['status'], where: base, _count: { _all: true } }),
    ]);
    const count = (s: string) => grouped.find(g => g.status === s)?._count._all ?? 0;
    return {
      items: rows.map(callbackDto),
      counts: {
        suggested: count('SUGGESTED'),
        scheduled: count('SCHEDULED'),
        dialling: count('DIALLING'),
        completed: count('COMPLETED'),
        cancelled: count('CANCELLED'),
        missed: count('MISSED'),
      },
    };
  });

  r.post('/callbacks/preview', {
    schema: { tags: ['callbacks'], body: CallbackPreviewZ, response: { 200: CallbackPreviewResZ } },
  }, async req => {
    const settings = await loadSettings(prisma, req.currentUser);
    return buildCallbackPlan(ctx, req.currentUser, settings, req.body);
  });

  r.post('/callbacks', {
    schema: { tags: ['callbacks'], body: CallbackCreateZ, response: { 200: CallbackZ } },
  }, req => createCallback(ctx, req.currentUser, req.body));

  r.post('/callbacks/:id/confirm', {
    schema: { tags: ['callbacks'], params: IdParamsZ, body: CallbackConfirmZ, response: { 200: CallbackZ } },
  }, req => confirmCallback(ctx, req.currentUser, req.params.id, req.body));

  r.post('/callbacks/:id/reschedule', {
    schema: { tags: ['callbacks'], params: IdParamsZ, body: CallbackRescheduleZ, response: { 200: CallbackZ } },
  }, req => rescheduleCallback(ctx, req.currentUser, req.params.id, req.body));

  r.post('/callbacks/:id/cancel', {
    schema: { tags: ['callbacks'], params: IdParamsZ, response: { 200: CallbackZ } },
  }, req => cancelCallback(ctx, req.currentUser, req.params.id));

  r.post('/callbacks/:id/trigger-now', {
    schema: { tags: ['callbacks'], params: IdParamsZ, body: CallbackTriggerZ, response: { 200: CallbackTriggerResZ } },
  }, req => triggerCallbackNow(ctx, req.currentUser, req.params.id, req.body));
}
