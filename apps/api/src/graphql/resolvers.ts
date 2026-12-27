import {
  RELEASE_STEPS,
  ValidationError,
  type CreateReleaseInput,
  type ReleaseRecord,
  type ToggleReleaseStepInput,
  type UpdateReleaseInput,
} from '@releasecheck/shared';
import mercurius from 'mercurius';
import type { SingleFlightLRUCache } from '../cache/releaseCache.js';
import type { ReleaseRepository } from '../db/repository.js';

const { ErrorWithProps } = mercurius;

function mapError(err: unknown): never {
  if (err instanceof ValidationError) {
    throw new ErrorWithProps(err.message, { code: err.code }, 400);
  }
  throw err;
}

export const LIST_CACHE_KEY = 'releases:all';
export const itemCacheKey = (id: string) => `release:${id}`;

export function createResolvers(
  repo: ReleaseRepository,
  cache: SingleFlightLRUCache<ReleaseRecord[] | ReleaseRecord | null>
) {
  return {
    Query: {
      releases: async () => {
        return (await cache.getOrLoad(LIST_CACHE_KEY, () => repo.list())) as ReleaseRecord[];
      },
      release: async (_parent: unknown, args: { id: string }) => {
        return (await cache.getOrLoad(itemCacheKey(args.id), () =>
          repo.findById(args.id)
        )) as ReleaseRecord | null;
      },
      stepDefinitions: () => RELEASE_STEPS,
    },
    Mutation: {
      createRelease: async (_parent: unknown, args: { input: CreateReleaseInput }) => {
        try {
          const created = await repo.create(args.input);
          cache.invalidateAll();
          return created;
        } catch (err) {
          mapError(err);
        }
      },
      updateRelease: async (
        _parent: unknown,
        args: { id: string; input: UpdateReleaseInput }
      ) => {
        try {
          const updated = await repo.update(args.id, args.input);
          if (updated) {
            cache.invalidateAll();
          }
          return updated;
        } catch (err) {
          mapError(err);
        }
      },
      toggleReleaseStep: async (_parent: unknown, args: { input: ToggleReleaseStepInput }) => {
        try {
          const updated = await repo.toggleStep(
            args.input.releaseId,
            args.input.stepId,
            args.input.completed
          );
          if (updated) {
            cache.invalidateAll();
          }
          return updated;
        } catch (err) {
          mapError(err);
        }
      },
      deleteRelease: async (_parent: unknown, args: { id: string }) => {
        const deleted = await repo.delete(args.id);
        if (deleted) {
          cache.invalidateAll();
        }
        return deleted;
      },
    },
  };
}
