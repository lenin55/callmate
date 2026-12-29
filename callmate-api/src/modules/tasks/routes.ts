import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  InstructZ, LangIdZ, ListenZ, PlanPreviewResZ, PlanPreviewZ, TaskConfirmZ, TaskCreateZ, TaskPatchZ, TaskSpeakResZ,
  TaskSpeakZ, TaskZ, type LiveEvent,
} from '@callmate/shared';
import { taskDto, transcriptLineDto } from '../../lib/dto';
import { AppError } from '../../lib/errors';
import { personaOf } from '../../lib/opening';
import { IdParamsZ, typed } from '../../lib/route';
import { serveEvents } from '../../lib/ws';
import { loadSettings } from '../me/service';
import { cancelTask, confirmTask, createTask, liveSession, ownContact, ownTask, partyOf, patchTask } from './service';

/** TaskPatchZ without the `language` default (zod 4 applies defaults inside partial(), which would reset it). */
const TaskPatchBodyZ = TaskPatchZ.extend({ language: z.union([LangIdZ, z.literal('auto')]).optional() });

export async function taskRoutes(app: FastifyInstance) {
  const r = typed(app);
  const ctx = app.ctx;
  const { prisma } = ctx;

  r.post('/plan/preview', { schema: { tags: ['tasks'], body: PlanPreviewZ, response: { 200: PlanPreviewResZ } } }, async req => {
    const goal = req.body.goal.trim();
    if (!goal) return { plan: [] };
    const settings = await loadSettings(prisma, req.currentUser);
    const contact = req.body.contactId ? await ownContact(ctx, req.currentUser.id, req.body.contactId) : null;
    const input = { goal, persona: personaOf(req.currentUser, settings), ...(contact ? { contact: partyOf(contact) } : {}) };
    const plan = ctx.agent.planAsync ? await ctx.agent.planAsync(input) : ctx.agent.plan(input);
    return { plan };
  });

  r.post('/tasks', { schema: { tags: ['tasks'], body: TaskCreateZ, response: { 200: TaskZ } } }, req => createTask(ctx, req.currentUser, req.body));

  r.get('/tasks/:id', { schema: { tags: ['tasks'], params: IdParamsZ, response: { 200: TaskZ } } }, async req => taskDto(await ownTask(ctx, req.currentUser.id, req.params.id)));

  r.patch('/tasks/:id', { schema: { tags: ['tasks'], params: IdParamsZ, body: TaskPatchBodyZ, response: { 200: TaskZ } } }, req => patchTask(ctx, req.currentUser, req.params.id, req.body));

  r.post('/tasks/:id/confirm', { schema: { tags: ['tasks'], params: IdParamsZ, body: TaskConfirmZ, response: { 200: TaskZ } } }, req => confirmTask(ctx, req.currentUser, req.params.id, req.body));

  r.post('/tasks/:id/cancel', { schema: { tags: ['tasks'], params: IdParamsZ, response: { 200: TaskZ } } }, req => cancelTask(ctx, req.currentUser, req.params.id));

  r.post('/tasks/:id/instruct', { schema: { tags: ['tasks'], params: IdParamsZ, body: InstructZ } }, async (req, reply) => {
    (await liveSession(ctx, req.currentUser, req.params.id)).instruct(req.body.text);
    return reply.code(204).send();
  });

  r.post('/tasks/:id/listen', { schema: { tags: ['tasks'], params: IdParamsZ, body: ListenZ } }, async (req, reply) => {
    (await liveSession(ctx, req.currentUser, req.params.id)).setListening(req.body.on);
    await prisma.callTask.update({ where: { id: req.params.id }, data: { listenLive: req.body.on } });
    return reply.code(204).send();
  });

  r.post('/tasks/:id/speak', { schema: { tags: ['tasks'], params: IdParamsZ, body: TaskSpeakZ, response: { 200: TaskSpeakResZ } } }, async req => {
    const session = await liveSession(ctx, req.currentUser, req.params.id);
    const turn = await session.speakAsCaller(req.body.text, req.body.detectedLanguage);
    return {
      replyText: turn.replyText,
      ...(turn.replyTranslation ? { replyTranslation: turn.replyTranslation } : {}),
      done: Boolean(turn.done),
      language: session.activeLanguage,
    };
  });

  r.post('/tasks/:id/takeover', { schema: { tags: ['tasks'], params: IdParamsZ } }, async (req, reply) => {
    await (await liveSession(ctx, req.currentUser, req.params.id)).takeOver();
    return reply.code(204).send();
  });

  r.post('/tasks/:id/end', { schema: { tags: ['tasks'], params: IdParamsZ } }, async (req, reply) => {
    const session = await liveSession(ctx, req.currentUser, req.params.id);
    void session.end().catch(err => req.log.error({ err }, 'ending call failed'));
    return reply.code(204).send();
  });

  app.get('/tasks/:id/live', { websocket: true }, (socket, req) => {
    const { id } = req.params as { id: string };
    serveEvents<LiveEvent>(socket, req, async () => {
      const user = req.currentUser;
      const session = ctx.live.outbound.get(id);
      if (session) {
        if (session.userId !== user.id) throw new AppError(404, 'NOT_FOUND', 'Task not found');
        return send => session.attach(send);
      }
      const task = await ownTask(ctx, user.id, id);
      if (!task.callId) {
        if (task.status === 'FAILED') throw new AppError(409, 'CALL_FAILED', 'This call could not be completed');
        throw new AppError(409, 'TASK_NOT_CONFIRMED', 'Confirm the call before opening the live view');
      }
      // Finished before this process started (or long ago): replay the outcome from the database.
      const lines = await prisma.transcriptLine.findMany({ where: { callId: task.callId }, orderBy: { idx: 'asc' } });
      const callId = task.callId;
      return send => {
        send({
          type: 'snapshot', status: task.status, elapsedSec: 0, listening: task.listenLive, tookOver: task.tookOver, goals: [],
          lines: lines.map(transcriptLineDto),
        });
        send({ type: 'ended', reason: task.tookOver ? 'takeover' : task.status === 'COMPLETED' ? 'done' : task.status === 'CANCELLED' ? 'cancelled' : 'user', callId, next: 'home' });
        return () => {};
      };
    });
  });
}
