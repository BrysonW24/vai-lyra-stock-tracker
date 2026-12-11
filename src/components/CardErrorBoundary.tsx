'use client';

import { Component, useTransition, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';

/** Keep a failed client card from replacing the rest of its page. */
export class CardErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return <CardFailureMessage message="This part did not load." onRetry={() => this.setState({ failed: false })} />;
    }
    return this.props.children;
  }
}

/** Also usable for a failed server read, whose retry requests fresh server props. */
export function CardLoadFailure({ message }: { message: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return <CardFailureMessage message={message} pending={pending} onRetry={() => startTransition(() => router.refresh())} />;
}

function CardFailureMessage({ message, pending, onRetry }: { message: string; pending?: boolean; onRetry: () => void }) {
  return (
    <div role="alert" className="space-y-2 text-sm text-ink-2">
      <p>{message}</p>
      <button type="button" disabled={pending} className="min-h-11 underline underline-offset-4" onClick={onRetry}>
        {pending ? 'Trying again…' : 'Try again'}
      </button>
    </div>
  );
}
