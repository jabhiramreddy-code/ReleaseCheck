import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import compress from '@fastify/compress';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import type { ReleaseRecord } from '@releasecheck/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import { GraphQLError } from 'graphql';
import mercurius from 'mercurius';
import { SingleFlightLRUCache } from './cache/releaseCache.js';
import type { AppConfig } from './config.js';
import { createDatabaseAdapter, type DatabaseAdapter } from './db/adapter.js';
import { ReleaseRepository } from './db/repository.js';
import { initializeSchema } from './db/schema.js';
import { createResolvers } from './graphql/resolvers.js';
import { typeDefs } from './graphql/schema.js';

export const API_VERSION = 'v4.2-final';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_STATIC_DIR = path.resolve(__dirname, '../../web/dist');

export interface AppInstance {
  fastify: FastifyInstance;
  listen(): Promise<string>;
  close(): Promise<void>;
  db: DatabaseAdapter;
  repo: ReleaseRepository;
  cache: SingleFlightLRUCache<ReleaseRecord[] | ReleaseRecord | null>;
}

/**
 * v4.0 Production-Hardened Server:
 * - Fastify 5 high-throughput HTTP engine with tuned keep-alive timeouts
 * - Mercurius GraphQL with JIT query compilation (jit: 1) & depth limit (5)
 * - Response compression (@fastify/compress: brotli / gzip / deflate)
 * - Bounded LRU + TTL cache with single-flight request coalescing
 * - Zero-overhead event-loop lag guard (250ms sampled, synchronous onRequest check)
 * - GraphQL internal error masking (exposes BAD_USER_INPUT / NOT_FOUND / SERVICE_UNAVAILABLE only)
 * - Static SPA serving via @fastify/static with index.html fallback (single-container deploys)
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

  const loopMonitor = monitorEventLoopDelay({ resolution: 20 });
  loopMonitor.enable();
  let cachedMeanLagMs = 0;
  const lagSampler = setInterval(() => {
    cachedMeanLagMs = loopMonitor.mean / 1e6;
  }, 250);
  lagSampler.unref();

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

  // Zero-overhead synchronous backpressure check against 250ms-sampled event-loop lag
  if (config.eventLoopLagLimitMs > 0) {
    fastify.addHook('onRequest', (request, reply, done) => {
      if (
        cachedMeanLagMs > config.eventLoopLagLimitMs &&
        request.url.startsWith('/graphql')
      ) {
        reply.header('Retry-After', '1');
        reply.code(503).send({
          errors: [
            {
              message: 'Server temporarily overloaded; please retry shortly.',
              extensions: { code: 'SERVICE_UNAVAILABLE' },
            },
          ],
        });
        return;
      }
      done();
    });
  }

  await fastify.register(mercurius, {
    schema: typeDefs,
    resolvers: createResolvers(repo, cache),
    path: '/graphql',
    jit: 1,
    queryDepth: 5,
    graphiql: config.nodeEnv !== 'production',
    errorFormatter(execution, ctx) {
      const formatted = mercurius.defaultErrorFormatter(execution, ctx);
      const errors = formatted.response.errors?.map((error) => {
        const code = error.extensions?.code;
        if (
          !error.path ||
          code === 'BAD_USER_INPUT' ||
          code === 'NOT_FOUND' ||
          code === 'SERVICE_UNAVAILABLE'
        ) {
          return error;
        }
        return new GraphQLError('Internal server error. Please try again.', {
          path: error.path,
          extensions: { code: 'INTERNAL_SERVER_ERROR' },
        });
      });
      return {
        statusCode: formatted.statusCode,
        response: { ...formatted.response, errors },
      };
    },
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
      eventLoopLagMs: {
        mean: Number((loopMonitor.mean / 1e6).toFixed(2)),
        p99: Number((loopMonitor.percentile(99) / 1e6).toFixed(2)),
      },
      cache: cache.getMetrics(),
    };
  });

  // Optionally serve the built React SPA from the same container/process
  const staticEnabled = config.serveStatic && fs.existsSync(DEFAULT_STATIC_DIR);
  if (staticEnabled) {
    await fastify.register(fastifyStatic, {
      root: DEFAULT_STATIC_DIR,
      prefix: '/',
      wildcard: false,
    });

    fastify.setNotFoundHandler((request, reply) => {
      if (
        request.url.startsWith('/graphql') ||
        request.url.startsWith('/graphiql') ||
        request.url.startsWith('/health') ||
        request.url.startsWith('/ready') ||
        request.url.startsWith('/metrics')
      ) {
        return reply.code(404).send({ error: 'Not Found' });
      }
      return reply.sendFile('index.html');
    });
  }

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
      clearInterval(lagSampler);
      loopMonitor.disable();
      await fastify.close();
      if (!injectedDb) {
        await db.close();
      }
    },
  };
}
