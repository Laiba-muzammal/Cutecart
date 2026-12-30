import 'dotenv/config';
import { createMailer } from './modules/notifications/mailer.js';
import { createApp } from './app.js';
import { closeAllPools, getAppPool, getMigratorPool } from './db/pool.js';
import { JobQueue } from './modules/jobs/queue.js';
import { registerM5Jobs } from './modules/orders/orders.jobs.js';
import { startM6Background } from './modules/m6/index.js';

const PORT = Number(process.env.PORT || 5000);
const mailer = createMailer();
const app = createApp({ appPool: getAppPool(), mailer });

const jobQueue = process.env.ENABLE_JOBS !== 'false' ? new JobQueue() : null;
if (jobQueue) {
  await jobQueue.start();
  await registerM5Jobs(jobQueue, getMigratorPool());
}
const m6 = await startM6Background({
  pool: getAppPool(),
  queue: jobQueue,
  mailer,
});
const server = app.listen(PORT, () => {
  console.log(`[server] CuteCart API listening on http://127.0.0.1:${PORT}`);
});

async function shutdown(signal) {
  console.log(`[server] Received ${signal}, shutting down gracefully...`);
  server.close(async () => {
    try {
      await m6.stop();
      if (jobQueue) await jobQueue.stop();
      await closeAllPools();
      process.exit(0);
    } catch (error) {
      console.error('[server] Failed to shut down cleanly:', error);
      process.exit(1);
    }
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
