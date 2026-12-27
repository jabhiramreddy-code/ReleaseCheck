import { loadConfig } from './config.js';
import { API_VERSION, createApp } from './server.js';

async function main() {
  const config = loadConfig();
  const app = await createApp(config);
  const url = await app.listen();
  console.log(`ReleaseCheck API (${API_VERSION}) listening on ${url} (driver=${config.dbDriver})`);

  const shutdown = async () => {
    await app.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start ReleaseCheck API:', err);
  process.exit(1);
});
