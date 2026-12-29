import { buildApp } from './app';

const app = await buildApp({ startJobs: true });
const port = app.ctx.config.PORT;
try {
  await app.listen({ port, host: '0.0.0.0' });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.once(sig, () => { void app.close().then(() => process.exit(0)); });
}
