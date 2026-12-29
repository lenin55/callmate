import type { FastifyRequest } from 'fastify';
import type { WebSocket } from 'ws';
import { AppError } from './errors';

const KEEPALIVE_MS = 25_000;

/** Close codes: 4401 bad token, 4403 forbidden/suspended, 4404 not found, 4409 wrong state. */
const closeCode = (err: unknown) => (err instanceof AppError ? 4000 + err.status : 1011);

/**
 * Serve server → client JSON events on a socket (already authenticated by the route's preHandler).
 * `open` resolves to a function that subscribes `send` and returns an unsubscribe. Errors become an
 * `error` event plus a close.
 */
export function serveEvents<E>(socket: WebSocket, req: FastifyRequest, open: () => Promise<(send: (e: E) => void) => () => void>): void {
  let off: (() => void) | null = null;
  let closed = false;
  const send = (e: E | { type: 'error'; code: string; message: string }) => {
    if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(e));
  };
  const ping = setInterval(() => { if (socket.readyState === socket.OPEN) socket.ping(); }, KEEPALIVE_MS);
  socket.on('close', () => { closed = true; clearInterval(ping); off?.(); });
  socket.on('message', () => { /* server → client only; client messages are ignored */ });
  open()
    .then(subscribe => { if (!closed) off = subscribe(send); })
    .catch(err => {
      const code = err instanceof AppError ? err.code : 'INTERNAL';
      const message = err instanceof AppError ? err.message : 'Something went wrong';
      if (!(err instanceof AppError)) req.log.error({ err }, 'websocket open failed');
      send({ type: 'error', code, message });
      socket.close(closeCode(err), code);
    });
}
