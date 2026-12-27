import type { DatabaseAdapter } from './adapter.js';

/**
 * v1.0 Baseline Schema:
 * - Stores completed steps as a JSONB array of integer IDs
 * - No secondary index on release_date
 */
export const BASELINE_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS releases (
  id UUID PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  release_date DATE NOT NULL,
  additional_info TEXT,
  completed_steps JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

export async function initializeSchema(db: DatabaseAdapter): Promise<void> {
  await db.exec(BASELINE_SCHEMA_SQL);
}
