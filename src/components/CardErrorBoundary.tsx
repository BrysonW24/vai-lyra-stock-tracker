'use client';

import { Component, type ReactNode } from 'react';

/** Keep a failed client card from replacing the rest of its page. */
export class CardErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return (
        <div role="alert" className="space-y-2 text-sm text-ink-2">
          <p>This part did not load.</p>
          <button type="button" className="min-h-11 underline underline-offset-4" onClick={() => this.setState({ failed: false })}>
            Try again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
