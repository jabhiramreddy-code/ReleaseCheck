import type { ReactNode } from 'react';

interface AppLayoutProps {
  children: ReactNode;
  error?: string | null;
  notice?: string | null;
  onDismissFeedback?: () => void;
}

export function AppLayout({ children, error, notice, onDismissFeedback }: AppLayoutProps) {
  return (
    <div className="page-shell">
      <header className="brand-header">
        <h1 className="brand-title">ReleaseCheck</h1>
        <p className="brand-subtitle">Your all-in-one release checklist tool</p>
      </header>

      <main className="main-container">
        {(error || notice) && (
          <div
            className={error ? 'feedback-banner feedback-error' : 'feedback-banner feedback-notice'}
            role={error ? 'alert' : 'status'}
          >
            <span>{error ?? notice}</span>
            {onDismissFeedback && (
              <button
                type="button"
                className="feedback-close"
                onClick={onDismissFeedback}
                aria-label="Dismiss message"
              >
                ×
              </button>
            )}
          </div>
        )}

        <section className="card-shell">{children}</section>
      </main>
    </div>
  );
}
