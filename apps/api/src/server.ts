import compress from '@fastify/compress';
import cors from '@fastify/cors';
import type { ReleaseRecord } from '@releasecheck/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import mercurius from 'mercurius';
import { SingleFlightLRUCache } from './cache/releaseCache.js';
import type { AppConfig } from './config.js';
import { createDatabaseAdapter, type DatabaseAdapter } from './db/adapter.js';
import { ReleaseRepository } from './db/repository.js';
import { initializeSchema } from './db/schema.js';
import { createResolvers } from './graphql/resolvers.js';
import { typeDefs } from './graphql/schema.js';

export const API_VERSION = 'v3.0-jit-and-cache';

export interface AppInstance {
  fastify: FastifyInstance;
  listen(): Promise<string>;
  close(): Promise<void>;
  db: DatabaseAdapter;
  repo: ReleaseRepository;
  cache: SingleFlightLRUCache<ReleaseRecord[] | ReleaseRecord | null>;
}

/**
 * v3.0 Optimized Server:
 * - Fastify 5 high-throughput HTTP engine with tuned keep-alive timeouts
 * - Mercurius GraphQL with JIT query compilation (jit: 1) & depth limit (5)
 * - Response compression (@fastify/compress: brotli / gzip / deflate)
 * - Bounded LRU + TTL cache with single-flight request coalescing
 * - /health, /ready (DB ping), and /metrics endpoints
 */
export async function createApp(
  config: AppConfig,
  injectedDb?: DatabaseAdapter
): Promise<AppInstance> {
  const db = injectedDb ?? (await createDatabaseAdapter(config));
  await initializeSchema(db);

  const repo = new ReleaseRepository(db);
  const cache = new SingleFlightLRUCache<ReleaseRecord[] | ReleaseRecord | null>(
    config.cacheMaxEntries,
    config.cacheTtlMs
  );

  const fastify = Fastify({
    logger: false,
    keepAliveTimeout: 65_000,
    requestTimeout: 10_000,
    bodyLimit: 1_048_576, // 1 MB
  });

  await fastify.register(cors, {
    origin: config.corsOrigin,
    methods: ['GET', 'POST', 'OPTIONS'],
  });

  await fastify.register(compress, {
    global: true,
    threshold: 1024,
  });

  await fastify.register(mercurius, {
    schema: typeDefs,
    resolvers: createResolvers(repo, cache),
    path: '/graphql',
    jit: 1,
    queryDepth: 5,
    graphiql: config.nodeEnv !== 'production',
  });

  fastify.get('/health', async () => ({
    status: 'ok',
    version: API_VERSION,
    driver: db.driver,
  }));

  fastify.get('/ready', async (_request, reply) => {
    try {
      await db.query('SELECT 1');
      return { status: 'ready', driver: db.driver };
    } catch {
      return reply.code(503).send({ status: 'not_ready' });
    }
  });

  fastify.get('/metrics', async () => {
    const memory = process.memoryUsage();
    return {
      version: API_VERSION,
      uptimeSec: Math.round(process.uptime()),
      driver: db.driver,
      memoryMb: {
        rss: Number((memory.rss / (1024 * 1024)).toFixed(1)),
        heapUsed: Number((memory.heapUsed / (1024 * 1024)).toFixed(1)),
      },
      cache: cache.getMetrics(),
    };
  });

  return {
    fastify,
    db,
    repo,
    cache,
    async listen() {
      const address = await fastify.listen({ port: config.port, host: config.host });
      return address;
    },
    async close() {
      await fastify.close();
      if (!injectedDb) {
        await db.close();
      }
    },
  };
}
