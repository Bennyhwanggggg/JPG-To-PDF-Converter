import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { buildToolPath, getRuntimeBasePath } from '../lib/router';

export interface ErrorBoundaryProps {
  children: React.ReactNode;
  resetKey?: string | number | null;
  onReset?: () => void;
  fallbackTitle?: string;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  override state: ErrorBoundaryState = {
    error: null,
  };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      error:
        error instanceof Error
          ? error
          : new Error(typeof error === 'string' ? error : 'Unexpected UI error'),
    };
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo): void {
    if (import.meta.env.DEV) {
      console.error('[OpenPDF ErrorBoundary]', error, info.componentStack);
    }
  }

  override componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  private handleReset = (): void => {
    this.setState({ error: null });
    if (this.props.onReset) {
      this.props.onReset();
      return;
    }
    if (typeof window !== 'undefined') {
      try {
        const hubPath = buildToolPath(null, getRuntimeBasePath());
        window.history.replaceState({}, '', hubPath);
        window.dispatchEvent(new PopStateEvent('popstate'));
      } catch {
        // ignore history security errors in sandboxed contexts
      }
    }
  };

  override render(): React.ReactNode {
    const { error } = this.state;
    if (!error) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        data-testid="error-boundary-fallback"
        className="mx-auto my-8 max-w-lg rounded-2xl border border-rose-200/90 bg-white p-6 text-center shadow-sm dark:border-rose-900/70 dark:bg-slate-900"
      >
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-rose-500/10 text-rose-600 dark:bg-rose-400/15 dark:text-rose-400">
          <AlertTriangle className="h-5 w-5" aria-hidden="true" />
        </div>
        <h2 className="mt-3.5 text-base font-semibold text-slate-900 dark:text-white">
          {this.props.fallbackTitle ?? 'Workspace encountered an unexpected issue'}
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          Your files stayed 100% local in browser memory and were never uploaded. Reset the
          workspace below to continue right away.
        </p>
        {error.message ? (
          <p
            data-testid="error-boundary-message"
            className="mt-3 truncate rounded-xl bg-slate-100 px-3 py-2 font-mono text-[11px] text-slate-700 dark:bg-slate-800 dark:text-slate-300"
          >
            {error.message}
          </p>
        ) : null}
        <div className="mt-5 flex justify-center">
          <button
            type="button"
            data-testid="error-boundary-reset"
            onClick={this.handleReset}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-100"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset Workspace</span>
          </button>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
