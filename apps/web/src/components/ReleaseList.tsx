import { formatDisplayDate, type ReleaseRecord } from '@releasecheck/shared';
import { BreadcrumbBar } from './BreadcrumbBar';
import { EyeIcon, PlusCircleIcon, TrashIcon } from './Icons';
import { StatusBadge } from './StatusBadge';

interface ReleaseListProps {
  releases: ReleaseRecord[];
  loading: boolean;
  onCreateNew: () => void;
  onView: (release: ReleaseRecord) => void;
  onRequestDelete: (release: ReleaseRecord) => void;
}

export function ReleaseList({
  releases,
  loading,
  onCreateNew,
  onView,
  onRequestDelete,
}: ReleaseListProps) {
  return (
    <>
      <BreadcrumbBar
        action={
          <button type="button" className="btn-primary" onClick={onCreateNew}>
            <span>New release</span>
            <PlusCircleIcon />
          </button>
        }
      />

      <div className="table-wrap">
        {loading ? (
          <div className="empty-state">Loading releases…</div>
        ) : releases.length === 0 ? (
          <div className="empty-state">
            <p className="empty-title">No releases yet</p>
            <p className="empty-copy">Create your first release to start tracking checklist steps.</p>
          </div>
        ) : (
          <table className="release-table">
            <thead>
              <tr>
                <th>Release</th>
                <th>Date</th>
                <th>Status</th>
                <th className="action-col">View</th>
                <th className="action-col">Delete</th>
              </tr>
            </thead>
            <tbody>
              {releases.map((release) => (
                <tr key={release.id}>
                  <td data-label="Release" className="cell-name">
                    <button
                      type="button"
                      className="row-title-btn"
                      onClick={() => onView(release)}
                    >
                      {release.name}
                    </button>
                  </td>
                  <td data-label="Date" className="cell-date">
                    {formatDisplayDate(release.date)}
                  </td>
                  <td data-label="Status">
                    <StatusBadge
                      status={release.status}
                      completedCount={release.completedCount}
                      totalSteps={release.totalSteps}
                    />
                  </td>
                  <td data-label="View" className="action-col">
                    <button
                      type="button"
                      className="table-action-btn"
                      onClick={() => onView(release)}
                      aria-label={`View ${release.name}`}
                    >
                      <span>View</span>
                      <EyeIcon />
                    </button>
                  </td>
                  <td data-label="Delete" className="action-col">
                    <button
                      type="button"
                      className="table-action-btn table-delete-btn"
                      onClick={() => onRequestDelete(release)}
                      aria-label={`Delete ${release.name}`}
                    >
                      <span>Delete</span>
                      <TrashIcon />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
