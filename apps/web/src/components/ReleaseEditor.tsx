import { useEffect, useState, type FormEvent } from 'react';
import {
  computeReleaseStatus,
  fromDateTimeLocalValue,
  toDateTimeLocalValue,
  TOTAL_STEPS,
  type CreateReleaseInput,
  type ReleaseRecord,
  type UpdateReleaseInput,
} from '@releasecheck/shared';
import { BreadcrumbBar } from './BreadcrumbBar';
import { CheckIcon, TrashIcon } from './Icons';
import { StatusBadge } from './StatusBadge';
import { StepChecklist } from './StepChecklist';

interface ReleaseEditorProps {
  mode: 'create' | 'edit';
  release: ReleaseRecord | null;
  saving: boolean;
  onBack: () => void;
  onCreate: (input: CreateReleaseInput) => Promise<void>;
  onUpdate: (id: string, input: UpdateReleaseInput) => Promise<void>;
  onToggleStep: (releaseId: string, stepId: number, completed: boolean) => Promise<void>;
  onRequestDelete?: (release: ReleaseRecord) => void;
}

function nowDateTimeLocal(): string {
  return toDateTimeLocalValue(new Date().toISOString());
}

export function ReleaseEditor({
  mode,
  release,
  saving,
  onBack,
  onCreate,
  onUpdate,
  onToggleStep,
  onRequestDelete,
}: ReleaseEditorProps) {
  const [name, setName] = useState(release?.name ?? '');
  const [date, setDate] = useState(
    release?.date ? toDateTimeLocalValue(release.date) : nowDateTimeLocal()
  );
  const [additionalInfo, setAdditionalInfo] = useState(release?.additionalInfo ?? '');
  const [draftSteps, setDraftSteps] = useState<number[]>(release?.completedStepIds ?? []);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    setName(release?.name ?? '');
    setDate(release?.date ? toDateTimeLocalValue(release.date) : nowDateTimeLocal());
    setAdditionalInfo(release?.additionalInfo ?? '');
    setDraftSteps(release?.completedStepIds ?? []);
    setFormError(null);
  }, [release?.id, mode]);

  const activeSteps = mode === 'edit' && release ? release.completedStepIds : draftSteps;
  const activeStatus = computeReleaseStatus(activeSteps);

  const handleStepToggle = async (stepId: number, completed: boolean) => {
    if (mode === 'edit' && release) {
      await onToggleStep(release.id, stepId, completed);
      return;
    }

    setDraftSteps((prev) => {
      const next = new Set(prev);
      if (completed) next.add(stepId);
      else next.delete(stepId);
      return Array.from(next).sort((a, b) => a - b);
    });
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError('Please enter a release name.');
      return;
    }
    if (!date) {
      setFormError('Please select a release date and time.');
      return;
    }

    let isoDateTime: string;
    try {
      isoDateTime = fromDateTimeLocalValue(date);
    } catch {
      setFormError('Please enter a valid release date and time.');
      return;
    }

    setFormError(null);
    if (mode === 'create') {
      await onCreate({
        name: trimmedName,
        date: isoDateTime,
        additionalInfo: additionalInfo.trim() || null,
        completedStepIds: draftSteps,
      });
      return;
    }

    if (release) {
      await onUpdate(release.id, {
        name: trimmedName,
        date: isoDateTime,
        additionalInfo: additionalInfo.trim() || null,
      });
    }
  };

  const breadcrumbLabel = mode === 'create' ? 'New release' : release?.name || 'Release';

  return (
    <>
      <BreadcrumbBar
        currentLabel={breadcrumbLabel}
        onNavigateRoot={onBack}
        action={
          mode === 'edit' && release && onRequestDelete ? (
            <button
              type="button"
              className="btn-primary"
              onClick={() => onRequestDelete(release)}
            >
              <span>Delete</span>
              <TrashIcon />
            </button>
          ) : undefined
        }
      />

      <form className="editor-body" onSubmit={handleSubmit} noValidate>
        <div className="editor-meta-row">
          <div className="field-group field-grow">
            <label htmlFor="release-name" className="field-label">
              Release
            </label>
            <input
              id="release-name"
              type="text"
              className="text-input"
              placeholder="e.g. Version 1.2.0"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={160}
              required
            />
          </div>

          <div className="field-group field-date">
            <label htmlFor="release-date" className="field-label">
              Date &amp; time
            </label>
            <input
              id="release-date"
              type="datetime-local"
              className="text-input"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              required
            />
          </div>

          <div className="field-group field-status">
            <span className="field-label">Status</span>
            <div className="status-display">
              <StatusBadge
                status={activeStatus}
                completedCount={activeSteps.length}
                totalSteps={TOTAL_STEPS}
              />
            </div>
          </div>
        </div>

        <StepChecklist
          completedStepIds={activeSteps}
          onToggle={(stepId, completed) => {
            void handleStepToggle(stepId, completed);
          }}
          disabled={saving}
        />

        <div className="field-group remarks-group">
          <label htmlFor="release-info" className="field-label">
            Additional remarks / tasks
          </label>
          <textarea
            id="release-info"
            className="text-area"
            rows={5}
            placeholder="Please enter any other important notes for the release"
            value={additionalInfo}
            onChange={(event) => setAdditionalInfo(event.target.value)}
            maxLength={5000}
          />
        </div>

        {formError && (
          <p className="inline-error" role="alert">
            {formError}
          </p>
        )}

        <div className="editor-footer">
          <button type="button" className="btn-secondary" onClick={onBack} disabled={saving}>
            Back to list
          </button>
          <button type="submit" className="btn-primary" disabled={saving}>
            <span>{saving ? 'Saving…' : 'Save'}</span>
            <CheckIcon />
          </button>
        </div>
      </form>
    </>
  );
}
