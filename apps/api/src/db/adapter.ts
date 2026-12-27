import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';
import type { AppConfig } from '../config.js';

export interface QueryResult<R = Record<string, unknown>> {
  rows: R[];
  rowCount: number;
}

export interface DatabaseAdapter {
  readonly driver: 'pg' | 'pglite';
  query<R = Record<string, unknown>>(
    sql: string,
    params?: unknown[],
    name?: string
  ): Promise<QueryResult<R>>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}

/**
 * Production PostgreSQL adapter using node-postgres connection pooling.
 */
export class PgAdapter implements DatabaseAdapter {
  public readonly driver = 'pg' as const;
  private readonly pool: pg.Pool;

  constructor(config: Pick<AppConfig, 'databaseUrl' | 'pgPoolMax' | 'pgSsl'>) {
    this.pool = new pg.Pool({
      connectionString: config.databaseUrl,
      max: config.pgPoolMax,
      ssl: config.pgSsl ? { rejectUnauthorized: false } : undefined,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
      statement_timeout: 5000,
      query_timeout: 5000,
      keepAlive: true,
    });
  }

  public async query<R = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
    name?: string
  ): Promise<QueryResult<R>> {
    const queryConfig: pg.QueryConfig = name
      ? { name, text: sql, values: params }
      : { text: sql, values: params };
    const result = await this.pool.query(queryConfig);
    return {
      rows: result.rows as R[],
      rowCount: result.rowCount ?? 0,
    };
  }

  public async exec(sql: string): Promise<void> {
    await this.pool.query(sql);
  }

  public async close(): Promise<void> {
    await this.pool.end();
  }
}

/**
 * Embedded PostgreSQL (WASM) adapter using @electric-sql/pglite.
 * Executes real PostgreSQL SQL without needing a background daemon (great for tests and local benchmarks).
 */
export class PgliteAdapter implements DatabaseAdapter {
  public readonly driver = 'pglite' as const;
  private readonly db: PGlite;

  constructor(dataDir?: string) {
    this.db = dataDir ? new PGlite(dataDir) : new PGlite();
  }

  public async query<R = Record<string, unknown>>(
    sql: string,
    params: unknown[] = []
  ): Promise<QueryResult<R>> {
    const result = await this.db.query<R>(sql, params);
    return {
      rows: result.rows,
      rowCount: result.affectedRows ?? result.rows.length,
    };
  }

  public async exec(sql: string): Promise<void> {
    await this.db.exec(sql);
  }

  public async close(): Promise<void> {
    await this.db.close();
  }
}

export async function createDatabaseAdapter(config: AppConfig): Promise<DatabaseAdapter> {
  if (config.dbDriver === 'pglite') {
    const dataDir = config.databaseUrl.startsWith('pglite://')
      ? config.databaseUrl.slice('pglite://'.length) || undefined
      : undefined;
    const adapter = new PgliteAdapter(dataDir === 'memory' ? undefined : dataDir);
    await adapter.query('SELECT 1');
    return adapter;
  }

  const adapter = new PgAdapter(config);
  await adapter.query('SELECT 1');
  return adapter;
}
