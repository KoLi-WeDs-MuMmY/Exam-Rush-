import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Command Center ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let friendly = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed?.error) {
          friendly = `Sync error (${parsed.operationType ?? 'read/write'} on ${
            parsed.path ?? 'Firestore'
          }): ${parsed.error}`;
        }
      } catch {
        // Keep plain message
      }

      return (
        <div className="flex min-h-screen items-center justify-center bg-[#060607] p-6 text-[#EDE8DF]">
          <div className="glass-surface w-full max-w-lg p-6">
            <p className="text-xs font-medium text-[#BFB4A0]">
              Recovery Mode · Local Progress Safe
            </p>
            <h1 className="font-display mt-1 text-xl font-bold text-[#F5F1EA]">
              Something interrupted cloud sync
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#9D9384]">
              {friendly}
            </p>
            <div className="mt-5 flex items-center gap-3">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="stone-btn-primary min-h-[44px] cursor-pointer"
              >
                Reload Command Center
              </button>
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="stone-btn-ghost min-h-[44px] cursor-pointer"
              >
                Continue Offline
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
