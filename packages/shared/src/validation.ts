import { isValidStepId, TOTAL_STEPS } from './steps.js';
import type { CreateReleaseInput, UpdateReleaseInput } from './types.js';

export class ValidationError extends Error {
  public readonly code = 'BAD_USER_INPUT';

  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_NAME_LENGTH = 160;
const MAX_INFO_LENGTH = 5000;

/**
 * Normalizes a date string (ISO YYYY-MM-DD or full ISO datetime) into YYYY-MM-DD.
 * Throws ValidationError if invalid.
 */
export function normalizeIsoDate(raw: string): string {
  if (typeof raw !== 'string') {
    throw new ValidationError('Release date is required.');
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new ValidationError('Release date is required.');
  }

  const candidate = ISO_DATE_RE.test(trimmed) ? trimmed : trimmed.slice(0, 10);
  if (!ISO_DATE_RE.test(candidate)) {
    throw new ValidationError(`Invalid release date "${trimmed}". Expected YYYY-MM-DD format.`);
  }

  const [y, m, d] = candidate.split('-').map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  if (
    parsed.getUTCFullYear() !== y ||
    parsed.getUTCMonth() !== m - 1 ||
    parsed.getUTCDate() !== d
  ) {
    throw new ValidationError(`Invalid calendar date "${candidate}".`);
  }
  return candidate;
}

/**
 * Formats an ISO YYYY-MM-DD (or ISO datetime) string as e.g. "September 20, 2022".
 */
export function formatDisplayDate(isoDate: string): string {
  const datePart = isoDate.slice(0, 10);
  if (!ISO_DATE_RE.test(datePart)) {
    return isoDate;
  }
  const [y, m, d] = datePart.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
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
