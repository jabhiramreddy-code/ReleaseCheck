import { useState } from 'react';
import type { CreateReleaseInput, ReleaseRecord, UpdateReleaseInput } from '@releasecheck/shared';
import { AppLayout } from './components/AppLayout';
import { ConfirmDialog } from './components/ConfirmDialog';
import { ReleaseEditor } from './components/ReleaseEditor';
import { ReleaseList } from './components/ReleaseList';
import { useReleases } from './hooks/useReleases';

type ViewState =
  | { type: 'list' }
  | { type: 'create' }
  | { type: 'edit'; releaseId: string };

export function App() {
  const {
    releases,
    loading,
    saving,
    error,
    notice,
    clearFeedback,
    createRelease,
    updateRelease,
    toggleStep,
    deleteRelease,
  } = useReleases();

  const [view, setView] = useState<ViewState>({ type: 'list' });
  const [deleteTarget, setDeleteTarget] = useState<ReleaseRecord | null>(null);

  const activeRelease =
    view.type === 'edit'
      ? releases.find((item) => item.id === view.releaseId) ?? null
      : null;

  const handleCreate = async (input: CreateReleaseInput) => {
    const created = await createRelease(input);
    setView({ type: 'edit', releaseId: created.id });
  };

  const handleUpdate = async (id: string, input: UpdateReleaseInput) => {
    await updateRelease(id, input);
    setView({ type: 'list' });
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    await deleteRelease(target.id, target.name);
    setDeleteTarget(null);
    if (view.type === 'edit' && view.releaseId === target.id) {
      setView({ type: 'list' });
    }
  };

  return (
    <AppLayout error={error} notice={notice} onDismissFeedback={clearFeedback}>
      {view.type === 'list' ? (
        <ReleaseList
          releases={releases}
          loading={loading}
          onCreateNew={() => {
            clearFeedback();
            setView({ type: 'create' });
          }}
          onView={(release) => {
            clearFeedback();
            setView({ type: 'edit', releaseId: release.id });
          }}
          onRequestDelete={(release) => setDeleteTarget(release)}
        />
      ) : (
        <ReleaseEditor
          mode={view.type}
          release={activeRelease}
          saving={saving}
          onBack={() => {
            clearFeedback();
            setView({ type: 'list' });
          }}
          onCreate={handleCreate}
          onUpdate={handleUpdate}
          onToggleStep={toggleStep}
          onRequestDelete={(release) => setDeleteTarget(release)}
        />
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete release?"
        description={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.name}"? This action cannot be undone.`
            : ''
        }
        busy={saving}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          void handleConfirmDelete();
        }}
      />
    </AppLayout>
  );
}

export default App;
