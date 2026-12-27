import http from 'node:http';
import cors from 'cors';
import express from 'express';
import { buildSchema } from 'graphql';
import { createHandler } from 'graphql-http/lib/use/express';
import type { AppConfig } from './config.js';
import { createDatabaseAdapter, type DatabaseAdapter } from './db/adapter.js';
import { ReleaseRepository } from './db/repository.js';
import { initializeSchema } from './db/schema.js';
import { createRootValue } from './graphql/resolvers.js';
import { typeDefs } from './graphql/schema.js';

export interface AppInstance {
  listen(): Promise<string>;
  close(): Promise<void>;
  db: DatabaseAdapter;
  repo: ReleaseRepository;
}

/**
 * v1.0 Baseline Server:
 * - Express + graphql-http (no query JIT compilation)
 * - No response compression
 * - No read cache or request coalescing
 */
export async function createApp(config: AppConfig, injectedDb?: DatabaseAdapter): Promise<AppInstance> {
  const db = injectedDb ?? (await createDatabaseAdapter(config));
  await initializeSchema(db);

  const repo = new ReleaseRepository(db);
  const schema = buildSchema(typeDefs);
  const rootValue = createRootValue(repo);

  const app = express();
  app.use(cors({ origin: config.corsOrigin }));

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      version: 'v2.0-db-optimized',
      driver: db.driver,
    });
  });

  app.all(
    '/graphql',
    createHandler({
      schema,
      rootValue,
    })
  );

  let server: http.Server | null = null;

  return {
    db,
    repo,
    async listen() {
      return new Promise<string>((resolve, reject) => {
        server = app.listen(config.port, config.host, () => {
          const address = server?.address();
          if (address && typeof address === 'object') {
            resolve(`http://127.0.0.1:${address.port}`);
          } else {
            resolve(`http://127.0.0.1:${config.port}`);
          }
        });
        server.on('error', reject);
      });
    },
    async close() {
      if (server) {
        await new Promise<void>((resolve, reject) => {
          server!.close((err) => (err ? reject(err) : resolve()));
        });
      }
      if (!injectedDb) {
        await db.close();
      }
    },
  };
}
