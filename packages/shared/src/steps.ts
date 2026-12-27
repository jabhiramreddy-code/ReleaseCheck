import type { ReleaseStepState, StepDefinition } from './types.js';

/**
 * The 7 fixed release checklist steps matching the ReleaseCheck specification & mockup.
 * Each step id (0..6) maps directly to bit (1 << id) in a 2-byte SMALLINT bitmask.
 */
export const RELEASE_STEPS: readonly StepDefinition[] = Object.freeze([
  {
    id: 0,
    key: 'prs_merged',
    label: 'All relevant GitHub pull requests have been merged',
  },
  {
    id: 1,
    key: 'changelog_updated',
    label: 'CHANGELOG.md files have been updated',
  },
  {
    id: 2,
    key: 'tests_passing',
    label: 'All tests are passing',
  },
  {
    id: 3,
    key: 'github_release_created',
    label: 'Releases in Github created',
  },
  {
    id: 4,
    key: 'deployed_demo',
    label: 'Deployed in demo',
  },
  {
    id: 5,
    key: 'tested_demo',
    label: 'Tested thoroughly in demo',
  },
  {
    id: 6,
    key: 'deployed_production',
    label: 'Deployed in production',
  },
]);

export const TOTAL_STEPS = RELEASE_STEPS.length;
export const ALL_STEPS_MASK = (1 << TOTAL_STEPS) - 1; // 127 (0b1111111)

export function isValidStepId(stepId: number): boolean {
  return Number.isInteger(stepId) && stepId >= 0 && stepId < TOTAL_STEPS;
}

export function stepBit(stepId: number): number {
  if (!isValidStepId(stepId)) {
    throw new RangeError(`Invalid step id: ${stepId}. Expected integer between 0 and ${TOTAL_STEPS - 1}.`);
  }
  return 1 << stepId;
}

export function maskToStepIds(mask: number): number[] {
  const safeMask = mask & ALL_STEPS_MASK;
  const ids: number[] = [];
  for (let i = 0; i < TOTAL_STEPS; i++) {
    if ((safeMask & (1 << i)) !== 0) {
      ids.push(i);
    }
  }
  return ids;
}

export function stepIdsToMask(stepIds: readonly number[]): number {
  let mask = 0;
  for (const id of stepIds) {
    if (!isValidStepId(id)) {
      throw new RangeError(`Invalid step id: ${id}. Expected integer between 0 and ${TOTAL_STEPS - 1}.`);
    }
    mask |= 1 << id;
  }
  return mask;
}

export function countCompletedSteps(mask: number): number {
  let value = mask & ALL_STEPS_MASK;
  let count = 0;
  while (value !== 0) {
    value &= value - 1;
    count++;
  }
  return count;
}

export function maskToReleaseSteps(mask: number): ReleaseStepState[] {
  const safeMask = mask & ALL_STEPS_MASK;
  return RELEASE_STEPS.map((step) => ({
    ...step,
    completed: (safeMask & (1 << step.id)) !== 0,
  }));
}
