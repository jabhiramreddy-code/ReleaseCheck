import { ALL_STEPS_MASK, stepIdsToMask } from './steps.js';
import type { ReleaseStatus } from './types.js';

/**
 * Computes release status strictly from completed steps:
 * - 0 steps completed -> 'planned'
 * - 1..6 steps completed -> 'ongoing'
 * - all 7 steps completed -> 'done'
 */
export function computeReleaseStatusFromMask(mask: number): ReleaseStatus {
  const safeMask = mask & ALL_STEPS_MASK;
  if (safeMask === 0) return 'planned';
  if (safeMask === ALL_STEPS_MASK) return 'done';
  return 'ongoing';
}

export function computeReleaseStatus(completedStepIds: readonly number[]): ReleaseStatus {
  return computeReleaseStatusFromMask(stepIdsToMask(completedStepIds));
}

export function formatReleaseStatus(status: ReleaseStatus): string {
  switch (status) {
    case 'planned':
      return 'Planned';
    case 'ongoing':
      return 'Ongoing';
    case 'done':
      return 'Done';
  }
}
