import { RELEASE_STEPS } from '@releasecheck/shared';

interface StepChecklistProps {
  completedStepIds: number[];
  onToggle: (stepId: number, completed: boolean) => void;
  disabled?: boolean;
}

export function StepChecklist({ completedStepIds, onToggle, disabled }: StepChecklistProps) {
  const completedSet = new Set(completedStepIds);

  return (
    <fieldset className="checklist" disabled={disabled}>
      <legend className="sr-only">Release checklist steps</legend>
      {RELEASE_STEPS.map((step) => {
        const checked = completedSet.has(step.id);
        const inputId = `release-step-${step.id}`;
        return (
          <label
            key={step.id}
            htmlFor={inputId}
            className={checked ? 'checklist-item is-checked' : 'checklist-item'}
          >
            <input
              id={inputId}
              type="checkbox"
              checked={checked}
              onChange={(event) => onToggle(step.id, event.target.checked)}
            />
            <span className="checklist-label">{step.label}</span>
          </label>
        );
      })}
    </fieldset>
  );
}
