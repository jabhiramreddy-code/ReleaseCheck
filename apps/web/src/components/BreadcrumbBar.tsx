import type { ReactNode } from 'react';
import { ChevronRightIcon } from './Icons';

interface BreadcrumbBarProps {
  currentLabel?: string;
  onNavigateRoot?: () => void;
  action?: ReactNode;
}

export function BreadcrumbBar({ currentLabel, onNavigateRoot, action }: BreadcrumbBarProps) {
  return (
    <div className="card-topbar">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        {currentLabel ? (
          <>
            <button type="button" className="breadcrumb-link" onClick={onNavigateRoot}>
              All releases
            </button>
            <span className="breadcrumb-sep" aria-hidden="true">
              <ChevronRightIcon />
            </span>
            <span className="breadcrumb-current">{currentLabel}</span>
          </>
        ) : (
          <span className="breadcrumb-muted">All releases</span>
        )}
      </nav>
      {action && <div className="topbar-action">{action}</div>}
    </div>
  );
}
