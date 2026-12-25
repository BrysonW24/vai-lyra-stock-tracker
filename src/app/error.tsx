'use client';

/**
 * Route-level error boundary. Before this existed, any render/data throw fell through to
 * Next's unbranded white error screen - the only truly unbranded surface in the app.
 * Deliberately dependency-light: an error boundary must not be able to crash itself.
 */
import { RefreshCw, RotateCw } from 'lucide-react';
import { useEffect } from 'react';
import { SystemMessage } from '@/components/SystemMessage';
import { claimReload, fileIsGone, isChunkLoadError, UPDATED_BUTTON, UPDATED_HINT, UPDATED_TITLE } from '@/lib/chunk-reload';

export default function ErrorBoundary({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    // Server logs carry the stack; the digest ties this render to that log line.
    console.error('[lyra] route error boundary:', error.digest ?? '', error);
    if (!isChunkLoadError(error)) return;
    // A page file that went away in a deploy: one full reload fetches the new ones. One that is still there was only
    // stopped, and a reload could bring back a page the reader is leaving.
    let here = true;
    void fileIsGone(error).then((gone) => { if (here && gone && claimReload(error)) window.location.reload(); });
    return () => { here = false; };
  }, [error]);

  // The one reload is spent (or impossible) and the page's files are still gone: say so, never "something broke".
  if (isChunkLoadError(error)) {
    return <SystemMessage icon={RefreshCw} title={UPDATED_TITLE} line={UPDATED_HINT} action={{ label: UPDATED_BUTTON, icon: RotateCw, onClick: () => window.location.reload() }} />;
  }

  // As system-states.html: one plain line, Try again re-renders the page, Home stays as a quiet link.
  return (
    <SystemMessage
      icon={RefreshCw}
      title="This page hit a problem"
      line="The rest of Lyra is working."
      action={{ label: 'Try again', icon: RotateCw, onClick: reset }}
      link={{ label: 'Back to Home', href: '/' }}
      reference={error.digest}
    />
  );
}
