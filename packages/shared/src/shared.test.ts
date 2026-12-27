import { describe, expect, it } from 'vitest';
import {
  ALL_STEPS_MASK,
  computeReleaseStatus,
  computeReleaseStatusFromMask,
  countCompletedSteps,
  formatDisplayDate,
  fromDateTimeLocalValue,
  maskToStepIds,
  normalizeIsoDate,
  RELEASE_STEPS,
  stepIdsToMask,
  toDateTimeLocalValue,
  validateCreateReleaseInput,
  validateStepToggle,
  validateUpdateReleaseInput,
  ValidationError,
} from './index.js';

describe('@releasecheck/shared', () => {
  it('defines 7 fixed steps with full mask 127', () => {
    expect(RELEASE_STEPS).toHaveLength(7);
    expect(ALL_STEPS_MASK).toBe(127);
  });

  it('converts between step IDs and bitmasks accurately', () => {
    expect(stepIdsToMask([])).toBe(0);
    expect(stepIdsToMask([0, 2, 6])).toBe(1 + 4 + 64);
    expect(maskToStepIds(69)).toEqual([0, 2, 6]);
    expect(countCompletedSteps(69)).toBe(3);
    expect(countCompletedSteps(ALL_STEPS_MASK)).toBe(7);
  });

  it('computes status strictly from completed steps', () => {
    expect(computeReleaseStatus([])).toBe('planned');
    expect(computeReleaseStatus([0])).toBe('ongoing');
    expect(computeReleaseStatus([0, 1, 2, 3, 4, 5])).toBe('ongoing');
    expect(computeReleaseStatus([0, 1, 2, 3, 4, 5, 6])).toBe('done');
    expect(computeReleaseStatusFromMask(ALL_STEPS_MASK)).toBe('done');
  });

  it('validates and normalizes release inputs and datetimes', () => {
    expect(normalizeIsoDate('2026-12-27')).toBe('2026-12-27T00:00:00.000Z');
    expect(normalizeIsoDate('2026-12-27T14:30:00Z')).toBe('2026-12-27T14:30:00.000Z');
    expect(normalizeIsoDate('2026-12-27T20:00:00+05:30')).toBe('2026-12-27T14:30:00.000Z');
    expect(formatDisplayDate('2022-09-20T14:30:00.000Z', 'UTC')).toMatch(/September 20, 2022/);
    expect(formatDisplayDate('2022-09-20T14:30:00.000Z', 'UTC')).toMatch(/2:30 PM/);
    expect(() => normalizeIsoDate('2026-02-31')).toThrow(ValidationError);
    expect(() => normalizeIsoDate('2026-02-31T12:00:00Z')).toThrow(ValidationError);
    expect(() => normalizeIsoDate('not-a-date')).toThrow(ValidationError);

    const localVal = toDateTimeLocalValue('2026-12-27T14:30:00.000Z');
    expect(localVal).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    expect(fromDateTimeLocalValue(localVal)).toBe('2026-12-27T14:30:00.000Z');

    const created = validateCreateReleaseInput({
      name: '  Version 2.0  ',
      date: '2026-12-27T14:30:00Z',
      additionalInfo: '  Final checks  ',
      completedStepIds: [3, 1, 1],
    });
    expect(created).toEqual({
      name: 'Version 2.0',
      date: '2026-12-27T14:30:00.000Z',
      additionalInfo: 'Final checks',
      completedStepIds: [1, 3],
    });

    expect(validateUpdateReleaseInput({ additionalInfo: '   ' })).toEqual({
      additionalInfo: null,
    });
    expect(() => validateStepToggle(9)).toThrow(ValidationError);
  });
});
