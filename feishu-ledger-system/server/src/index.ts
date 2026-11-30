import { createApp } from './app';
import { config } from './config';
import { loadFieldMatrix } from './permission/fieldPolicy';
import { pool } from './data/db';

async function main() {
  await loadFieldMatrix();
  const app = createApp();

  const server = app.listen(config.port, () => {
    console.log(`[server] listening on http://127.0.0.1:${config.port}`);
  });

  const shutdown = async () => {
    server.close();
    await pool.end().catch(() => undefined);
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[server] failed to start', err);
  process.exit(1);
});
