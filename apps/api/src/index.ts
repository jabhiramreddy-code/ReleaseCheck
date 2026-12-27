import cluster from 'node:cluster';
import os from 'node:os';
import { loadConfig } from './config.js';
import { API_VERSION, createApp } from './server.js';

async function startWorker() {
  const config = loadConfig();
  const app = await createApp(config);
  const url = await app.listen();
  console.log(
    `ReleaseCheck API (${API_VERSION}) pid=${process.pid} listening on ${url} (driver=${config.dbDriver}, static=${config.serveStatic})`
  );

  let closing = false;
  const shutdown = async (signal: string) => {
    if (closing) return;
    closing = true;
    console.log(`Received ${signal}, shutting down gracefully...`);
    try {
      await app.close();
      process.exit(0);
    } catch (err) {
      console.error('Error during shutdown:', err);
      process.exit(1);
    }
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

async function main() {
  const config = loadConfig();
  const requestedWorkers =
    config.workers === 'auto'
      ? Math.max(1, os.availableParallelism())
      : Math.max(1, Math.floor(config.workers));

  if (requestedWorkers > 1 && cluster.isPrimary && config.dbDriver === 'pg') {
    console.log(`Starting ReleaseCheck primary pid=${process.pid} with ${requestedWorkers} workers`);
    for (let i = 0; i < requestedWorkers; i++) {
      cluster.fork();
    }
    cluster.on('exit', (worker, code) => {
      console.warn(`Worker pid=${worker.process.pid} exited (code=${code}); restarting...`);
      cluster.fork();
    });
    return;
  }

  await startWorker();
}

main().catch((err) => {
  console.error('Failed to start ReleaseCheck API:', err);
  process.exit(1);
});
