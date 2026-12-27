import { randomUUID } from 'node:crypto';
import {
  computeReleaseStatusFromMask,
  countCompletedSteps,
  maskToReleaseSteps,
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

interface BaselineReleaseRow {
  id: string;
  name: string;
  release_date: string | Date;
  additional_info: string | null;
  completed_steps: number[] | string;
  created_at: string | Date;
  updated_at: string | Date;
}

function toIsoDate(value: string | Date): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function toIsoTimestamp(value: string | Date): string {
  if (value instanceof Date) return value.toISOString();
  return new Date(value).toISOString();
}

function parseStepIds(raw: number[] | string): number[] {
  if (Array.isArray(raw)) return [...raw].sort((a, b) => a - b);
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.sort((a, b) => a - b) : [];
  } catch {
    return [];
  }
}

function mapRow(row: BaselineReleaseRow): ReleaseRecord {
  const completedStepIds = parseStepIds(row.completed_steps);
  const completedMask = stepIdsToMask(completedStepIds);
  return {
    id: row.id,
    name: row.name,
    date: toIsoDate(row.release_date),
    status: computeReleaseStatusFromMask(completedMask),
    additionalInfo: row.additional_info,
    completedStepIds,
    completedMask,
    completedCount: countCompletedSteps(completedMask),
    totalSteps: TOTAL_STEPS,
    steps: maskToReleaseSteps(completedMask),
    createdAt: toIsoTimestamp(row.created_at),
    updatedAt: toIsoTimestamp(row.updated_at),
  };
}

/**
 * v1.0 Baseline Repository:
 * - SELECT * without index, sorted in JavaScript
 * - JSONB array serialization for completed_steps
 * - Naive 2-roundtrip toggleReleaseStep (SELECT -> mutate array in JS -> UPDATE)
 */
export class ReleaseRepository {
  constructor(private readonly db: DatabaseAdapter) {}

  public async list(): Promise<ReleaseRecord[]> {
    const result = await this.db.query<BaselineReleaseRow>('SELECT * FROM releases');
    const items = result.rows.map(mapRow);
    return items.sort((a, b) => {
      const byDate = b.date.localeCompare(a.date);
      if (byDate !== 0) return byDate;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }

  public async findById(id: string): Promise<ReleaseRecord | null> {
    const result = await this.db.query<BaselineReleaseRow>(
      'SELECT * FROM releases WHERE id = $1',
      [id]
    );
    if (result.rows.length === 0) return null;
    return mapRow(result.rows[0]);
  }

  public async create(input: CreateReleaseInput): Promise<ReleaseRecord> {
    const clean = validateCreateReleaseInput(input);
    const id = randomUUID();
    const result = await this.db.query<BaselineReleaseRow>(
      `INSERT INTO releases (id, name, release_date, additional_info, completed_steps)
       VALUES ($1, $2, $3::date, $4, $5::jsonb)
       RETURNING *`,
      [id, clean.name, clean.date, clean.additionalInfo, JSON.stringify(clean.completedStepIds)]
    );
    return mapRow(result.rows[0]);
  }

  public async update(id: string, input: UpdateReleaseInput): Promise<ReleaseRecord | null> {
    const existing = await this.findById(id);
    if (!existing) return null;

    const patch = validateUpdateReleaseInput(input);
    const name = patch.name ?? existing.name;
    const date = patch.date ?? existing.date;
    const additionalInfo =
      patch.additionalInfo !== undefined ? patch.additionalInfo : existing.additionalInfo;
    const completedStepIds = patch.completedStepIds ?? existing.completedStepIds;

    const result = await this.db.query<BaselineReleaseRow>(
      `UPDATE releases
       SET name = $1,
           release_date = $2::date,
           additional_info = $3,
           completed_steps = $4::jsonb,
           updated_at = NOW()
       WHERE id = $5
       RETURNING *`,
      [name, date, additionalInfo, JSON.stringify(completedStepIds), id]
    );
    return result.rows.length > 0 ? mapRow(result.rows[0]) : null;
  }

  public async toggleStep(
    releaseId: string,
    stepId: number,
    completed: boolean
  ): Promise<ReleaseRecord | null> {
    validateStepToggle(stepId);
    // Naive 2-roundtrip read-modify-write (non-atomic under concurrent toggles)
    const existing = await this.findById(releaseId);
    if (!existing) return null;

    const nextSet = new Set(existing.completedStepIds);
    if (completed) nextSet.add(stepId);
    else nextSet.delete(stepId);
    const nextSteps = Array.from(nextSet).sort((a, b) => a - b);

    const result = await this.db.query<BaselineReleaseRow>(
      `UPDATE releases
       SET completed_steps = $1::jsonb,
           updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [JSON.stringify(nextSteps), releaseId]
    );
    return result.rows.length > 0 ? mapRow(result.rows[0]) : null;
  }

  public async delete(id: string): Promise<boolean> {
    const result = await this.db.query<{ id: string }>(
      'DELETE FROM releases WHERE id = $1 RETURNING id',
      [id]
    );
    return result.rows.length > 0;
  }
}
