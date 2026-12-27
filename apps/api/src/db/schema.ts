import type { DatabaseAdapter } from './adapter.js';

/**
 * v4.2 Schema:
 * - Stores release_date as TIMESTAMPTZ (full mandatory datetime per assessment spec).
 * - Stores the 7 release step states as a compact 2-byte SMALLINT bitmask (0..127)
 *   with a CHECK constraint guaranteeing only valid step bits (0..6).
 * - Composite B-tree index on (release_date DESC, created_at DESC) for index-ordered reads.
 * - Idempotent startup migrations upgrade legacy JSONB completed_steps -> SMALLINT
 *   and legacy DATE release_date -> TIMESTAMPTZ.
 */
export const OPTIMIZED_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS releases (
  id UUID PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  release_date TIMESTAMPTZ NOT NULL,
  additional_info TEXT,
  completed_steps SMALLINT NOT NULL DEFAULT 0 CHECK (completed_steps >= 0 AND completed_steps <= 127),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_releases_date_desc
  ON releases (release_date DESC, created_at DESC);
`;

async function migrateLegacyJsonbColumn(db: DatabaseAdapter): Promise<void> {
  const check = await db.query<{ data_type: string }>(
    `SELECT data_type
     FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'releases'
       AND column_name = 'completed_steps'`
  );

  if (check.rows.length === 0 || check.rows[0].data_type !== 'jsonb') {
    return;
  }

  await db.exec(`
    ALTER TABLE releases ADD COLUMN completed_steps_mask SMALLINT NOT NULL DEFAULT 0;
    UPDATE releases r
    SET completed_steps_mask = COALESCE((
      SELECT SUM(DISTINCT (1 << (elem::int)))::smallint
      FROM jsonb_array_elements_text(r.completed_steps) AS elem
      WHERE elem::int BETWEEN 0 AND 6
    ), 0);
    ALTER TABLE releases DROP COLUMN completed_steps;
    ALTER TABLE releases RENAME COLUMN completed_steps_mask TO completed_steps;
    ALTER TABLE releases
      ADD CONSTRAINT releases_completed_steps_check
      CHECK (completed_steps >= 0 AND completed_steps <= 127);
  `);
}

async function migrateLegacyDateColumn(db: DatabaseAdapter): Promise<void> {
  const check = await db.query<{ data_type: string }>(
    `SELECT data_type
     FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'releases'
       AND column_name = 'release_date'`
  );

  if (check.rows.length === 0 || check.rows[0].data_type !== 'date') {
    return;
  }

  await db.exec(`
    ALTER TABLE releases
      ALTER COLUMN release_date TYPE TIMESTAMPTZ
      USING (release_date::timestamp AT TIME ZONE 'UTC');
  `);
}

export async function initializeSchema(db: DatabaseAdapter): Promise<void> {
  await db.exec(OPTIMIZED_SCHEMA_SQL);
  await migrateLegacyJsonbColumn(db);
  await migrateLegacyDateColumn(db);
}
