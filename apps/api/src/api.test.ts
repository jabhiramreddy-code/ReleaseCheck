import { afterEach, describe, expect, it } from 'vitest';
import { SingleFlightLRUCache } from './cache/releaseCache.js';
import { loadConfig } from './config.js';
import { PgliteAdapter } from './db/adapter.js';
import { initializeSchema } from './db/schema.js';
import { createApp, type AppInstance } from './server.js';

describe('ReleaseCheck API', () => {
  let app: AppInstance | null = null;

  afterEach(async () => {
    if (app) {
      await app.close();
      app = null;
    }
  });

  async function setupApp() {
    app = await createApp(
      loadConfig({
        dbDriver: 'pglite',
        databaseUrl: 'pglite://memory',
        nodeEnv: 'test',
        serveStatic: false,
        cacheTtlMs: 30_000,
        eventLoopLagLimitMs: 0,
      })
    );
    return app;
  }

  async function gql<T>(
    instance: AppInstance,
    query: string,
    variables?: Record<string, unknown>
  ): Promise<{ data?: T; errors?: Array<{ message: string }> }> {
    const res = await instance.fastify.inject({
      method: 'POST',
      url: '/graphql',
      payload: { query, variables },
    });
    return JSON.parse(res.body);
  }

  it('supports full GraphQL CRUD and auto-computed status transitions', async () => {
    const instance = await setupApp();

    const createdRes = await gql<{
      createRelease: {
        id: string;
        date: string;
        status: string;
        completedCount: number;
        completedMask: number;
      };
    }>(
      instance,
      `mutation($input: CreateReleaseInput!) {
        createRelease(input: $input) {
          id date status completedCount completedMask
        }
      }`,
      {
        input: {
          name: 'Version 1.0.0',
          date: '2026-12-27T14:30:00.000Z',
          additionalInfo: 'Initial release notes',
        },
      }
    );

    expect(createdRes.errors).toBeUndefined();
    const id = createdRes.data!.createRelease.id;
    expect(createdRes.data!.createRelease.date).toBe('2026-12-27T14:30:00.000Z');
    expect(createdRes.data!.createRelease.status).toBe('planned');
    expect(createdRes.data!.createRelease.completedMask).toBe(0);

    // Toggle step 0 ON -> ongoing
    const stepOn = await gql<{
      toggleReleaseStep: { status: string; completedCount: number; completedMask: number };
    }>(
      instance,
      `mutation($input: ToggleReleaseStepInput!) {
        toggleReleaseStep(input: $input) { status completedCount completedMask }
      }`,
      { input: { releaseId: id, stepId: 0, completed: true } }
    );
    expect(stepOn.data!.toggleReleaseStep).toEqual({
      status: 'ongoing',
      completedCount: 1,
      completedMask: 1,
    });

    // Complete remaining steps atomically -> done
    for (let stepId = 1; stepId < 7; stepId++) {
      await gql(
        instance,
        `mutation($input: ToggleReleaseStepInput!) {
          toggleReleaseStep(input: $input) { id }
        }`,
        { input: { releaseId: id, stepId, completed: true } }
      );
    }

    const doneRes = await gql<{
      release: { status: string; completedCount: number; completedMask: number };
    }>(instance, `query($id: ID!) { release(id: $id) { status completedCount completedMask } }`, {
      id,
    });
    expect(doneRes.data!.release).toEqual({
      status: 'done',
      completedCount: 7,
      completedMask: 127,
    });

    // Uncheck step 3 -> ongoing
    const stepOff = await gql<{ toggleReleaseStep: { status: string; completedCount: number } }>(
      instance,
      `mutation($input: ToggleReleaseStepInput!) {
        toggleReleaseStep(input: $input) { status completedCount }
      }`,
      { input: { releaseId: id, stepId: 3, completed: false } }
    );
    expect(stepOff.data!.toggleReleaseStep).toEqual({ status: 'ongoing', completedCount: 6 });

    // Update additionalInfo only (preserve steps)
    const updatedRes = await gql<{
      updateRelease: { additionalInfo: string | null; completedCount: number };
    }>(
      instance,
      `mutation($id: ID!, $input: UpdateReleaseInput!) {
        updateRelease(id: $id, input: $input) { additionalInfo completedCount }
      }`,
      { id, input: { additionalInfo: 'Updated notes' } }
    );
    expect(updatedRes.data!.updateRelease).toEqual({
      additionalInfo: 'Updated notes',
      completedCount: 6,
    });

    // Delete release -> removed from list
    const deleted = await gql<{ deleteRelease: boolean }>(
      instance,
      `mutation($id: ID!) { deleteRelease(id: $id) }`,
      { id }
    );
    expect(deleted.data!.deleteRelease).toBe(true);

    const listRes = await gql<{ releases: unknown[] }>(instance, `query { releases { id } }`);
    expect(listRes.data!.releases).toHaveLength(0);
  });

  it('rejects invalid input cleanly and returns health/ready/metrics', async () => {
    const instance = await setupApp();

    const invalid = await gql(
      instance,
      `mutation { createRelease(input: { name: "  ", date: "2026-12-27" }) { id } }`
    );
    expect(invalid.errors).toBeDefined();
    expect(invalid.errors![0].message).toMatch(/required/i);

    const health = await instance.fastify.inject({ method: 'GET', url: '/health' });
    expect(health.statusCode).toBe(200);
    expect(JSON.parse(health.body).status).toBe('ok');

    const ready = await instance.fastify.inject({ method: 'GET', url: '/ready' });
    expect(ready.statusCode).toBe(200);
    expect(JSON.parse(ready.body).status).toBe('ready');

    const metrics = await instance.fastify.inject({ method: 'GET', url: '/metrics' });
    expect(metrics.statusCode).toBe(200);
    expect(JSON.parse(metrics.body).cache).toBeDefined();
  });

  it('coalesces concurrent cache misses (single-flight) and invalidates properly', async () => {
    const cache = new SingleFlightLRUCache<string>(10, 10_000);
    let loadCalls = 0;

    const loader = async () => {
      loadCalls++;
      await new Promise((resolve) => setTimeout(resolve, 25));
      return 'value-1';
    };

    const results = await Promise.all([
      cache.getOrLoad('k', loader),
      cache.getOrLoad('k', loader),
      cache.getOrLoad('k', loader),
    ]);

    expect(results).toEqual(['value-1', 'value-1', 'value-1']);
    expect(loadCalls).toBe(1);
    expect(cache.getMetrics().coalesced).toBe(2);

    const hit = await cache.getOrLoad('k', loader);
    expect(hit).toBe('value-1');
    expect(cache.getMetrics().hits).toBe(1);

    cache.invalidateAll();
    const afterInvalidate = await cache.getOrLoad('k', async () => {
      loadCalls++;
      return 'value-2';
    });
    expect(afterInvalidate).toBe('value-2');
    expect(loadCalls).toBe(2);
  });

  it('migrates legacy JSONB completed_steps and DATE release_date idempotently', async () => {
    const db = new PgliteAdapter();
    try {
      await db.exec(`
        CREATE TABLE releases (
          id UUID PRIMARY KEY,
          name VARCHAR(160) NOT NULL,
          release_date DATE NOT NULL,
          additional_info TEXT,
          completed_steps JSONB NOT NULL DEFAULT '[]'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        INSERT INTO releases (id, name, release_date, completed_steps)
        VALUES ('11111111-1111-4111-8111-111111111111', 'Legacy v1', '2026-10-01', '[0, 2, 6]'::jsonb);
      `);

      await initializeSchema(db);
      const colTypes = await db.query<{ column_name: string; data_type: string }>(
        `SELECT column_name, data_type
         FROM information_schema.columns
         WHERE table_schema = 'public'
           AND table_name = 'releases'
           AND column_name IN ('completed_steps', 'release_date')`
      );
      const typeMap = Object.fromEntries(colTypes.rows.map((r) => [r.column_name, r.data_type]));
      expect(typeMap.completed_steps).toBe('smallint');
      expect(typeMap.release_date).toBe('timestamp with time zone');

      const res = await db.query<{ completed_steps: number; release_date: Date | string }>(
        `SELECT completed_steps, release_date FROM releases WHERE id = '11111111-1111-4111-8111-111111111111'`
      );
      expect(Number(res.rows[0].completed_steps)).toBe(69);
      expect(new Date(res.rows[0].release_date).toISOString()).toBe('2026-10-01T00:00:00.000Z');
    } finally {
      await db.close();
    }
  });

  it('masks unexpected internal GraphQL errors without leaking raw details', async () => {
    const instance = await setupApp();
    const res = await gql(
      instance,
      `mutation { deleteRelease(id: "not-a-valid-uuid") }`
    );
    expect(res.errors).toBeDefined();
    expect(res.errors![0].message).toBe('Internal server error. Please try again.');
    expect((res.errors![0] as { extensions?: { code?: string } }).extensions?.code).toBe(
      'INTERNAL_SERVER_ERROR'
    );
  });
});
