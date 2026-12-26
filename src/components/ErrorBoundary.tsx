import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

function downloadEmergencyBackup() {
  try {
    const rawProblems = localStorage.getItem('lc_tracker_problems_v2');
    const rawGoals = localStorage.getItem('lc_tracker_goals_v1');
    const payload = {
      version: 2,
      exportedAt: Date.now(),
      username: localStorage.getItem('lc_tracker_username_v1') || '',
      problems: rawProblems ? JSON.parse(rawProblems) : [],
      goals: rawGoals ? JSON.parse(rawGoals) : undefined,
      theme: localStorage.getItem('lc_tracker_theme_v1') || undefined,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `leethoot-recovery-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  } catch {
    // ignore storage errors
  }
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  declare readonly props: Readonly<ErrorBoundaryProps>;
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('LeetHoot render error:', error, info);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen flex items-center justify-center px-4">
        <div className="neo-card w-full max-w-md rounded-3xl p-6 space-y-4 text-center">
          <img
            src="/logo.png"
            alt="LeetHoot"
            className="w-12 h-12 object-contain mx-auto select-none"
          />
          <div className="space-y-1.5">
            <h1 className="text-base font-semibold text-neo-primary">Something went wrong</h1>
            <p className="text-xs text-neo-muted leading-relaxed break-words">
              {this.state.message}
            </p>
          </div>
          <div className="flex items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={downloadEmergencyBackup}
              className="neo-btn h-9 px-4 rounded-xl text-xs font-medium text-neo-secondary hover:text-neo-primary"
            >
              Export Backup
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="neo-btn-accent h-9 px-4 rounded-xl text-xs font-semibold"
            >
              Reload
            </button>
          </div>
        </div>
      </div>
    );
  }
}
