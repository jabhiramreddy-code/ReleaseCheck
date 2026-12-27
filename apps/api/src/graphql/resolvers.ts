import {
  RELEASE_STEPS,
  type CreateReleaseInput,
  type ToggleReleaseStepInput,
  type UpdateReleaseInput,
} from '@releasecheck/shared';
import type { ReleaseRepository } from '../db/repository.js';

export function createRootValue(repo: ReleaseRepository) {
  return {
    releases: () => repo.list(),
    release: ({ id }: { id: string }) => repo.findById(id),
    stepDefinitions: () => RELEASE_STEPS,

    createRelease: ({ input }: { input: CreateReleaseInput }) => repo.create(input),
    updateRelease: ({ id, input }: { id: string; input: UpdateReleaseInput }) =>
      repo.update(id, input),
    toggleReleaseStep: ({ input }: { input: ToggleReleaseStepInput }) =>
      repo.toggleStep(input.releaseId, input.stepId, input.completed),
    deleteRelease: ({ id }: { id: string }) => repo.delete(id),
  };
}
