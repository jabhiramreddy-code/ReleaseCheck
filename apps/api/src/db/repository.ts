import { randomUUID } from 'node:crypto';
import {
  ALL_STEPS_MASK,
  computeReleaseStatusFromMask,
  countCompletedSteps,
  maskToReleaseSteps,
  maskToStepIds,
  stepBit,
  stepIdsToMask,
  TOTAL_STEPS,
  validateCreateReleaseInput,
  validateStepToggle,
  validateUpdateReleaseInput,
  type CreateReleaseInput,
  type ReleaseRecord,
  type UpdateReleaseInput,
} from '@releasecheck/shared';
import type { DatabaseAdapter } from './adapter.js';

interface BitmaskReleaseRow {
  id: string;
  name: string;
  release_date: string | Date;
  additional_info: string | null;
  completed_steps: number;
  created_at: string | Date;
  updated_at: string | Date;
}

const RELEASE_COLUMNS =
  'id, name, release_date, additional_info, completed_steps, created_at, updated_at';

function toIsoDate(value: string | Date): string {
  if (value instanceof Date) return value.toISOString();
  return new Date(value).toISOString();
}

function toIsoTimestamp(value: string | Date): string {
  if (value instanceof Date) return value.toISOString();
  return new Date(value).toISOString();
}

function mapRow(row: BitmaskReleaseRow): ReleaseRecord {
  const completedMask = Number(row.completed_steps) & ALL_STEPS_MASK;
  return {
    id: row.id,
    name: row.name,
    date: toIsoDate(row.release_date),
    status: computeReleaseStatusFromMask(completedMask),
    additionalInfo: row.additional_info,
    completedStepIds: maskToStepIds(completedMask),
    completedMask,
    completedCount: countCompletedSteps(completedMask),
    totalSteps: TOTAL_STEPS,
    steps: maskToReleaseSteps(completedMask),
    createdAt: toIsoTimestamp(row.created_at),
    updatedAt: toIsoTimestamp(row.updated_at),
  };
}

/**
 * v2.0 DB-Optimized Repository:
 * - Explicit column projection (no SELECT *)
 * - Indexed database-side sorting (ORDER BY release_date DESC, created_at DESC)
 * - 2-byte SMALLINT bitmask storage instead of JSONB array
 * - Single atomic bitwise UPDATE ... RETURNING for toggleStep (zero race conditions, 1 roundtrip)
 * - Single atomic UPDATE ... RETURNING for partial updates using COALESCE/boolean flags
 * - Named prepared statements for node-postgres
 */
export class ReleaseRepository {
  constructor(private readonly db: DatabaseAdapter) {}

  public async list(): Promise<ReleaseRecord[]> {
    const result = await this.db.query<BitmaskReleaseRow>(
      `SELECT ${RELEASE_COLUMNS}
       FROM releases
       ORDER BY release_date DESC, created_at DESC`,
      [],
      'list_releases_v2'
    );
    return result.rows.map(mapRow);
  }

  public async findById(id: string): Promise<ReleaseRecord | null> {
    const result = await this.db.query<BitmaskReleaseRow>(
      `SELECT ${RELEASE_COLUMNS}
       FROM releases
       WHERE id = $1`,
      [id],
      'find_release_by_id_v2'
    );
    if (result.rows.length === 0) return null;
    return mapRow(result.rows[0]);
  }

  public async create(input: CreateReleaseInput): Promise<ReleaseRecord> {
    const clean = validateCreateReleaseInput(input);
    const id = randomUUID();
    const mask = stepIdsToMask(clean.completedStepIds);
    const result = await this.db.query<BitmaskReleaseRow>(
      `INSERT INTO releases (id, name, release_date, additional_info, completed_steps)
       VALUES ($1, $2, $3::timestamptz, $4, $5::smallint)
       RETURNING ${RELEASE_COLUMNS}`,
      [id, clean.name, clean.date, clean.additionalInfo, mask],
      'create_release_v2'
    );
    return mapRow(result.rows[0]);
  }

  public async update(id: string, input: UpdateReleaseInput): Promise<ReleaseRecord | null> {
    const patch = validateUpdateReleaseInput(input);
    const hasName = patch.name !== undefined;
    const hasDate = patch.date !== undefined;
    const hasInfo = patch.additionalInfo !== undefined;
    const hasSteps = patch.completedStepIds !== undefined;
    const mask = hasSteps ? stepIdsToMask(patch.completedStepIds!) : 0;

    // Single roundtrip update preserving omitted fields (including explicit null for additionalInfo)
    const result = await this.db.query<BitmaskReleaseRow>(
      `UPDATE releases
       SET name = CASE WHEN $2::boolean THEN $3 ELSE name END,
           release_date = CASE WHEN $4::boolean THEN $5::timestamptz ELSE release_date END,
           additional_info = CASE WHEN $6::boolean THEN $7 ELSE additional_info END,
           completed_steps = CASE WHEN $8::boolean THEN $9::smallint ELSE completed_steps END,
           updated_at = NOW()
       WHERE id = $1
       RETURNING ${RELEASE_COLUMNS}`,
      [
        id,
        hasName,
        patch.name ?? null,
        hasDate,
        patch.date ?? null,
        hasInfo,
        patch.additionalInfo ?? null,
        hasSteps,
        mask,
      ],
      'update_release_v2'
    );
    return result.rows.length > 0 ? mapRow(result.rows[0]) : null;
  }

  public async toggleStep(
    releaseId: string,
    stepId: number,
    completed: boolean
  ): Promise<ReleaseRecord | null> {
    validateStepToggle(stepId);
    const bit = stepBit(stepId);

    // Single atomic roundtrip using PostgreSQL bitwise OR / AND
    const sql = completed
      ? `UPDATE releases
         SET completed_steps = (completed_steps | $2::smallint),
             updated_at = NOW()
         WHERE id = $1
         RETURNING ${RELEASE_COLUMNS}`
      : `UPDATE releases
         SET completed_steps = (completed_steps & $2::smallint),
             updated_at = NOW()
         WHERE id = $1
         RETURNING ${RELEASE_COLUMNS}`;

    const operand = completed ? bit : ALL_STEPS_MASK - bit;
    const statementName = completed ? 'toggle_step_on_v2' : 'toggle_step_off_v2';

    const result = await this.db.query<BitmaskReleaseRow>(sql, [releaseId, operand], statementName);
    return result.rows.length > 0 ? mapRow(result.rows[0]) : null;
  }

  public async delete(id: string): Promise<boolean> {
    const result = await this.db.query<{ id: string }>(
      'DELETE FROM releases WHERE id = $1 RETURNING id',
      [id],
      'delete_release_v2'
    );
    return result.rows.length > 0;
  }
}
