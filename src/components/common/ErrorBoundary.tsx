import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw, Home } from 'lucide-react';

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
  fallbackMessage?: string;
  onReset?: () => void;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught an unhandled error:', error, errorInfo);
  }

  public handleReset = () => {
    this.setState({ hasError: false, error: null });
    if (this.props.onReset) {
      this.props.onReset();
    }
  };

  public render() {
    if (this.state.hasError) {
      const title = this.props.fallbackTitle || 'Unable to display this studio';
      const message =
        this.props.fallbackMessage ||
        'An unexpected error occurred while rendering this view. Your data remains safe.';

      return (
        <div
          className="studio-card"
          style={{
            margin: '2rem auto',
            maxWidth: '620px',
            padding: '2.25rem 2rem',
            textAlign: 'center',
          }}
        >
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 48,
              height: 48,
              backgroundColor: 'var(--sig-rose-bg)',
              border: '1px solid var(--sig-rose-border)',
              borderRadius: '14px',
              color: 'var(--sig-rose-text)',
              marginBottom: '1rem',
            }}
          >
            <AlertTriangle size={22} />
          </div>

          <h2
            className="font-display"
            style={{
              fontSize: '1.35rem',
              color: 'var(--text-primary)',
              margin: '0 0 0.45rem',
            }}
          >
            {title}
          </h2>

          <p
            style={{
              fontSize: '0.88rem',
              color: 'var(--text-secondary)',
              lineHeight: 1.55,
              margin: '0 0 1.4rem',
            }}
          >
            {message}
          </p>

          {this.state.error && (
            <div
              className="studio-well font-mono"
              style={{
                marginBottom: '1.4rem',
                textAlign: 'left',
                padding: '0.75rem 1rem',
                fontSize: '0.76rem',
                color: 'var(--sig-rose-text)',
                maxHeight: '120px',
                overflowY: 'auto',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-all',
              }}
            >
              {this.state.error.message}
            </div>
          )}

          <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="studio-btn-primary" onClick={this.handleReset}>
              <RefreshCw size={14} /> Try Again
            </button>
            <button
              type="button"
              className="studio-btn-secondary"
              onClick={() => {
                this.setState({ hasError: false, error: null });
                window.location.href = '/dashboard';
              }}
            >
              <Home size={14} /> Return to Dashboard
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
