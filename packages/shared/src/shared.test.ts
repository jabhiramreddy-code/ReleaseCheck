import { describe, expect, it } from 'vitest';
import {
  ALL_STEPS_MASK,
  computeReleaseStatus,
  computeReleaseStatusFromMask,
  countCompletedSteps,
  formatDisplayDate,
  maskToStepIds,
  normalizeIsoDate,
  RELEASE_STEPS,
  stepIdsToMask,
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

  it('validates and normalizes release inputs and dates', () => {
    expect(normalizeIsoDate('2026-12-27')).toBe('2026-12-27');
    expect(normalizeIsoDate('2026-12-27T10:30:00Z')).toBe('2026-12-27');
    expect(formatDisplayDate('2022-09-20')).toBe('September 20, 2022');
    expect(() => normalizeIsoDate('2026-02-31')).toThrow(ValidationError);

    const created = validateCreateReleaseInput({
      name: '  Version 2.0  ',
      date: '2026-12-27',
      additionalInfo: '  Final checks  ',
      completedStepIds: [3, 1, 1],
    });
    expect(created).toEqual({
      name: 'Version 2.0',
      date: '2026-12-27',
      additionalInfo: 'Final checks',
      completedStepIds: [1, 3],
    });

    expect(validateUpdateReleaseInput({ additionalInfo: '   ' })).toEqual({
      additionalInfo: null,
    });
    expect(() => validateStepToggle(9)).toThrow(ValidationError);
  });
});
