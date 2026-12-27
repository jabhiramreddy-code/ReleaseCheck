import { formatReleaseStatus, type ReleaseStatus } from '@releasecheck/shared';

interface StatusBadgeProps {
  status: ReleaseStatus;
  completedCount?: number;
  totalSteps?: number;
}

export function StatusBadge({ status, completedCount, totalSteps }: StatusBadgeProps) {
  const showProgress = completedCount !== undefined && totalSteps !== undefined;
  return (
    <span className={`status-pill status-${status}`}>
      <span>{formatReleaseStatus(status)}</span>
      {showProgress && (
        <span className="status-progress">
          {completedCount}/{totalSteps}
        </span>
      )}
    </span>
  );
}
