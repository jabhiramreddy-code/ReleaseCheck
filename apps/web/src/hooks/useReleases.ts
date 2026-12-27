import { useCallback, useEffect, useState } from 'react';
import {
  computeReleaseStatusFromMask,
  countCompletedSteps,
  maskToReleaseSteps,
  maskToStepIds,
  stepBit,
  type CreateReleaseInput,
  type ReleaseRecord,
  type UpdateReleaseInput,
} from '@releasecheck/shared';
import { releaseApi } from '../api/releaseApi';

function sortReleases(list: ReleaseRecord[]): ReleaseRecord[] {
  return [...list].sort((a, b) => {
    const byDate = b.date.localeCompare(a.date);
    if (byDate !== 0) return byDate;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

function applyOptimisticStep(
  release: ReleaseRecord,
  stepId: number,
  completed: boolean
): ReleaseRecord {
  const bit = stepBit(stepId);
  const nextMask = completed
    ? release.completedMask | bit
    : release.completedMask & ~bit;
  return {
    ...release,
    completedMask: nextMask,
    completedStepIds: maskToStepIds(nextMask),
    completedCount: countCompletedSteps(nextMask),
    status: computeReleaseStatusFromMask(nextMask),
    steps: maskToReleaseSteps(nextMask),
  };
}

export function useReleases() {
  const [releases, setReleases] = useState<ReleaseRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const clearFeedback = useCallback(() => {
    setError(null);
    setNotice(null);
  }, []);

  const flashNotice = useCallback((message: string) => {
    setNotice(message);
    window.setTimeout(() => {
      setNotice((current) => (current === message ? null : current));
    }, 3000);
  }, []);

  const refresh = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const items = await releaseApi.list(signal);
      setReleases(sortReleases(items));
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setError(err instanceof Error ? err.message : 'Failed to load releases.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    return () => controller.abort();
  }, [refresh]);

  const createRelease = useCallback(
    async (input: CreateReleaseInput): Promise<ReleaseRecord> => {
      setSaving(true);
      setError(null);
      try {
        const created = await releaseApi.create(input);
        setReleases((prev) => sortReleases([created, ...prev]));
        flashNotice(`Created "${created.name}".`);
        return created;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to create release.';
        setError(message);
        throw err;
      } finally {
        setSaving(false);
      }
    },
    [flashNotice]
  );

  const updateRelease = useCallback(
    async (id: string, input: UpdateReleaseInput): Promise<ReleaseRecord> => {
      setSaving(true);
      setError(null);
      try {
        const updated = await releaseApi.update(id, input);
        setReleases((prev) =>
          sortReleases(prev.map((item) => (item.id === updated.id ? updated : item)))
        );
        flashNotice(`Saved "${updated.name}".`);
        return updated;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to save release.';
        setError(message);
        throw err;
      } finally {
        setSaving(false);
      }
    },
    [flashNotice]
  );

  const toggleStep = useCallback(
    async (releaseId: string, stepId: number, completed: boolean): Promise<void> => {
      setError(null);
      let snapshot: ReleaseRecord | undefined;

      setReleases((prev) =>
        prev.map((item) => {
          if (item.id !== releaseId) return item;
          snapshot = item;
          return applyOptimisticStep(item, stepId, completed);
        })
      );

      try {
        const updated = await releaseApi.toggleStep(releaseId, stepId, completed);
        setReleases((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item))
        );
      } catch (err) {
        if (snapshot) {
          const rollback = snapshot;
          setReleases((prev) =>
            prev.map((item) => (item.id === rollback.id ? rollback : item))
          );
        }
        setError(err instanceof Error ? err.message : 'Failed to update step.');
      }
    },
    []
  );

  const deleteRelease = useCallback(
    async (id: string, name?: string): Promise<void> => {
      setSaving(true);
      setError(null);
      try {
        await releaseApi.remove(id);
        setReleases((prev) => prev.filter((item) => item.id !== id));
        flashNotice(name ? `Deleted "${name}".` : 'Release deleted.');
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to delete release.';
        setError(message);
        throw err;
      } finally {
        setSaving(false);
      }
    },
    [flashNotice]
  );

  return {
    releases,
    loading,
    saving,
    error,
    notice,
    clearFeedback,
    refresh,
    createRelease,
    updateRelease,
    toggleStep,
    deleteRelease,
  };
}
