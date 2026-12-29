import type { FastifyInstance } from 'fastify';
import { ScreeningReplyZ, ScreeningZ, SimulateIncomingZ, type LiveEvent } from '@callmate/shared';
import { screeningDto, transcriptLineDto } from '../../lib/dto';
import { notFound } from '../../lib/errors';
import { IdParamsZ, typed } from '../../lib/route';
import { serveEvents } from '../../lib/ws';
import { liveScreening, ownScreening, startScreening } from './service';

export async function screeningRoutes(app: FastifyInstance) {
  const r = typed(app);
  const ctx = app.ctx;

  r.post('/dev/simulate-incoming', { schema: { tags: ['screening'], body: SimulateIncomingZ, response: { 200: ScreeningZ } } }, async req => {
    if (ctx.config.isProd) throw notFound('Route');
    return startScreening(ctx, req.currentUser, req.body.kind, req.body.language, req.body.contactId);
  });

  r.get('/screenings/:id', { schema: { tags: ['screening'], params: IdParamsZ, response: { 200: ScreeningZ } } }, async req => screeningDto(await ownScreening(ctx, req.currentUser.id, req.params.id)));

  r.post('/screenings/:id/reply', { schema: { tags: ['screening'], params: IdParamsZ, body: ScreeningReplyZ } }, async (req, reply) => {
    await (await liveScreening(ctx, req.currentUser.id, req.params.id)).reply(req.body);
    return reply.code(204).send();
  });

  const action = (path: string, run: (rt: Awaited<ReturnType<typeof liveScreening>>) => Promise<void>) =>
    r.post(`/screenings/:id/${path}`, { schema: { tags: ['screening'], params: IdParamsZ } }, async (req, reply) => {
      await run(await liveScreening(ctx, req.currentUser.id, req.params.id));
      return reply.code(204).send();
    });
  action('pickup', rt => rt.pickUp());
  action('decline', rt => rt.decline());
  action('block', rt => rt.block());
  action('end', rt => rt.end());

  app.get('/screenings/:id/live', { websocket: true }, (socket, req) => {
    const { id } = req.params as { id: string };
    serveEvents<LiveEvent>(socket, req, async () => {
      const user = req.currentUser;
      const row = await ownScreening(ctx, user.id, id);
      const rt = ctx.live.screenings.get(id);
      if (rt) return send => rt.attach(send);
      const lines = row.callId ? await ctx.prisma.transcriptLine.findMany({ where: { callId: row.callId }, orderBy: { idx: 'asc' } }) : [];
      return send => {
        send({ type: 'snapshot', status: row.status, lines: lines.map(transcriptLineDto), goals: [], elapsedSec: 0, listening: true, tookOver: false });
        send({ type: 'ended', reason: row.kind === 'spam' ? 'spam_blocked' : 'replied', callId: row.callId, next: row.kind === 'spam' ? 'home' : 'detail' });
        return () => {};
      };
    });
  });
}
