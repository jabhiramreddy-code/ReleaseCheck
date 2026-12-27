import dotenv from 'dotenv';

dotenv.config();

export type DbDriver = 'pg' | 'pglite';

export interface AppConfig {
  port: number;
  host: string;
  nodeEnv: string;
  dbDriver: DbDriver;
  databaseUrl: string;
  pgPoolMax: number;
  pgSsl: boolean;
  corsOrigin: string | boolean;
  cacheTtlMs: number;
  cacheMaxEntries: number;
  serveStatic: boolean;
  workers: number | 'auto';
  eventLoopLagLimitMs: number;
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const rawUrl = process.env.DATABASE_URL ?? 'postgres://releasecheck:releasecheck@localhost:5432/releasecheck';
  const inferredDriver: DbDriver =
    process.env.DB_DRIVER === 'pglite' || rawUrl.startsWith('pglite://') ? 'pglite' : 'pg';

  const rawCors = process.env.CORS_ORIGIN;
  const corsOrigin =
    !rawCors || rawCors === '*'
      ? true
      : rawCors.includes(',')
        ? rawCors.split(',').map((s) => s.trim())
        : rawCors;

  return {
    port: overrides.port ?? Number(process.env.PORT ?? 4000),
    host: overrides.host ?? (process.env.HOST ?? '0.0.0.0'),
    nodeEnv: overrides.nodeEnv ?? (process.env.NODE_ENV ?? 'development'),
    dbDriver: overrides.dbDriver ?? inferredDriver,
    databaseUrl: overrides.databaseUrl ?? rawUrl,
    pgPoolMax: overrides.pgPoolMax ?? Number(process.env.PG_POOL_MAX ?? 25),
    pgSsl: overrides.pgSsl ?? process.env.PG_SSL === 'true',
    corsOrigin: overrides.corsOrigin ?? (corsOrigin as string | boolean),
    cacheTtlMs: overrides.cacheTtlMs ?? Number(process.env.CACHE_TTL_MS ?? 30000),
    cacheMaxEntries: overrides.cacheMaxEntries ?? Number(process.env.CACHE_MAX_ENTRIES ?? 256),
    serveStatic: overrides.serveStatic ?? (process.env.SERVE_STATIC === 'true' || process.env.NODE_ENV === 'production'),
    workers:
      overrides.workers ??
      (process.env.WORKERS === 'auto' ? 'auto' : Number(process.env.WORKERS ?? 1)),
    eventLoopLagLimitMs:
      overrides.eventLoopLagLimitMs ?? Number(process.env.EVENT_LOOP_LAG_LIMIT_MS ?? 1000),
  };
}
