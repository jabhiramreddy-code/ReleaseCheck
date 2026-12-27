import { isValidStepId, TOTAL_STEPS } from './steps.js';
import type { CreateReleaseInput, UpdateReleaseInput } from './types.js';

export class ValidationError extends Error {
  public readonly code = 'BAD_USER_INPUT';

  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

const ISO_DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_DATETIME_RE =
  /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(?:\.\d{1,3})?)?(Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?$/;
const MAX_NAME_LENGTH = 160;
const MAX_INFO_LENGTH = 5000;

function assertValidCalendarDate(y: number, m: number, d: number, raw: string): void {
  if (y < 1 || y > 9999) {
    throw new ValidationError(`Invalid release date "${raw}". Year must be between 0001 and 9999.`);
  }
  const check = new Date(Date.UTC(y, m - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== m - 1 ||
    check.getUTCDate() !== d
  ) {
    throw new ValidationError(`Invalid calendar date "${raw}".`);
  }
}

/**
 * Normalizes a date-only string (YYYY-MM-DD) or ISO-8601 datetime string
 * into a canonical UTC ISO-8601 timestamp (e.g. "2026-12-27T14:30:00.000Z").
 * Throws ValidationError if invalid.
 */
export function normalizeIsoDate(raw: string): string {
  if (typeof raw !== 'string') {
    throw new ValidationError('Release date and time is required.');
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new ValidationError('Release date and time is required.');
  }

  const dateOnlyMatch = ISO_DATE_ONLY_RE.exec(trimmed);
  if (dateOnlyMatch) {
    const [, ys, ms, ds] = dateOnlyMatch;
    assertValidCalendarDate(Number(ys), Number(ms), Number(ds), trimmed);
    return `${trimmed}T00:00:00.000Z`;
  }

  const dateTimeMatch = ISO_DATETIME_RE.exec(trimmed);
  if (!dateTimeMatch) {
    throw new ValidationError(
      `Invalid release date "${trimmed}". Expected ISO-8601 datetime (e.g. YYYY-MM-DDTHH:mm:ssZ) or YYYY-MM-DD.`
    );
  }

  const [, ys, ms, ds] = dateTimeMatch;
  assertValidCalendarDate(Number(ys), Number(ms), Number(ds), trimmed);

  const parsed = new Date(trimmed);
  if (!Number.isFinite(parsed.getTime())) {
    throw new ValidationError(`Invalid release datetime "${trimmed}".`);
  }
  return parsed.toISOString();
}

export const normalizeIsoDateTime = normalizeIsoDate;

/**
 * Formats an ISO-8601 datetime string as e.g. "September 20, 2022, 2:30 PM".
 * Uses the viewer's local timezone unless `timeZone` is explicitly provided.
 */
export function formatDisplayDate(isoDateTime: string, timeZone?: string): string {
  const parsed = new Date(isoDateTime);
  if (!Number.isFinite(parsed.getTime())) {
    return isoDateTime;
  }
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    ...(timeZone ? { timeZone } : {}),
  }).format(parsed);
}

/**
 * Formats an ISO-8601 datetime into a local "YYYY-MM-DDTHH:mm" value
 * suitable for `<input type="datetime-local">`.
 */
export function toDateTimeLocalValue(isoDateTime: string): string {
  const parsed = new Date(isoDateTime);
  if (!Number.isFinite(parsed.getTime())) {
    return '';
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}T${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`;
}

/**
 * Converts a local `<input type="datetime-local">` value ("YYYY-MM-DDTHH:mm")
 * into a canonical UTC ISO-8601 timestamp string.
 */
export function fromDateTimeLocalValue(localValue: string): string {
  const trimmed = localValue.trim();
  if (!trimmed) {
    throw new ValidationError('Release date and time is required.');
  }
  const parsed = new Date(trimmed);
  if (!Number.isFinite(parsed.getTime())) {
    throw new ValidationError(`Invalid release datetime "${trimmed}".`);
  }
  return parsed.toISOString();
}

export function validateStepIds(stepIds: readonly number[]): number[] {
  if (!Array.isArray(stepIds)) {
    throw new ValidationError('completedStepIds must be an array of integers.');
  }
  const unique = new Set<number>();
  for (const id of stepIds) {
    if (!isValidStepId(id)) {
      throw new ValidationError(`Invalid step id ${String(id)}. Must be an integer between 0 and ${TOTAL_STEPS - 1}.`);
    }
    unique.add(id);
  }
  return Array.from(unique).sort((a, b) => a - b);
}

export function validateCreateReleaseInput(input: CreateReleaseInput): {
  name: string;
  date: string;
  additionalInfo: string | null;
  completedStepIds: number[];
} {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name) {
    throw new ValidationError('Release name is required.');
  }
  if (name.length > MAX_NAME_LENGTH) {
    throw new ValidationError(`Release name must be at most ${MAX_NAME_LENGTH} characters.`);
  }

  const date = normalizeIsoDate(input.date);

  let additionalInfo: string | null = null;
  if (input.additionalInfo !== undefined && input.additionalInfo !== null) {
    const trimmed = String(input.additionalInfo).trim();
    if (trimmed.length > MAX_INFO_LENGTH) {
      throw new ValidationError(`Additional info must be at most ${MAX_INFO_LENGTH} characters.`);
    }
    additionalInfo = trimmed.length > 0 ? trimmed : null;
  }

  const completedStepIds =
    input.completedStepIds !== undefined ? validateStepIds(input.completedStepIds) : [];

  return { name, date, additionalInfo, completedStepIds };
}

export function validateUpdateReleaseInput(input: UpdateReleaseInput): {
  name?: string;
  date?: string;
  additionalInfo?: string | null;
  completedStepIds?: number[];
} {
  const patch: {
    name?: string;
    date?: string;
    additionalInfo?: string | null;
    completedStepIds?: number[];
  } = {};

  if (input.name !== undefined) {
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (!name) {
      throw new ValidationError('Release name cannot be empty.');
    }
    if (name.length > MAX_NAME_LENGTH) {
      throw new ValidationError(`Release name must be at most ${MAX_NAME_LENGTH} characters.`);
    }
    patch.name = name;
  }

  if (input.date !== undefined) {
    patch.date = normalizeIsoDate(input.date);
  }

  if (input.additionalInfo !== undefined) {
    if (input.additionalInfo === null) {
      patch.additionalInfo = null;
    } else {
      const trimmed = String(input.additionalInfo).trim();
      if (trimmed.length > MAX_INFO_LENGTH) {
        throw new ValidationError(`Additional info must be at most ${MAX_INFO_LENGTH} characters.`);
      }
      patch.additionalInfo = trimmed.length > 0 ? trimmed : null;
    }
  }

  if (input.completedStepIds !== undefined) {
    patch.completedStepIds = validateStepIds(input.completedStepIds);
  }

  return patch;
}

export function validateStepToggle(stepId: number): number {
  if (!isValidStepId(stepId)) {
    throw new ValidationError(`Invalid step id ${String(stepId)}. Must be an integer between 0 and ${TOTAL_STEPS - 1}.`);
  }
  return stepId;
}
