import React from 'react';
import { X } from 'lucide-react';

interface State {
  error: string | null;
}

/** Shows a friendly screen instead of a blank page if something crashes while rendering. */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: unknown): State {
    return { error: error instanceof Error ? error.message : String(error) };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    console.error('App crashed:', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-warm-cream">
        <div className="bg-warm-paper p-8 rounded-card shadow-xl max-w-md w-full text-center space-y-6">
          <div className="w-16 h-16 bg-red-100 text-red-600 rounded-full flex items-center justify-center mx-auto">
            <X size={32} />
          </div>
          <h2 className="text-2xl font-serif italic">Oops, something went wrong</h2>
          <p className="text-warm-muted text-sm break-words">{this.state.error}</p>
          <button
            onClick={() => window.location.reload()}
            className="w-full bg-warm-olive text-on-primary p-4 rounded-btn font-sans font-bold uppercase tracking-widest"
          >
            Reload
          </button>
        </div>
      </div>
    );
  }
}
