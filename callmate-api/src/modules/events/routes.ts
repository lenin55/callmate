import type { FastifyInstance } from 'fastify';
import type { UserEvent } from '@callmate/shared';
import { serveEvents } from '../../lib/ws';

/** `/v1/events`: per-user push channel (incoming-call heads-up, data-changed nudges). */
export async function eventRoutes(app: FastifyInstance) {
  app.get('/events', { websocket: true }, (socket, req) => {
    serveEvents<UserEvent>(socket, req, async () => {
      const user = req.currentUser;
      return send => {
        send({ type: 'hello' });
        return app.ctx.userEvents.subscribe(user.id, send);
      };
    });
  });
}
