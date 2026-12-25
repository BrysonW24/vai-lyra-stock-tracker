'use client';

import { useEffect, useState } from 'react';
import AppErrorBoundary from '@/app/error';
import { LocalTime } from '@/components/LocalTime';
import { Action, HeadlineFigure, Notice } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { isChunkLoadError } from '@/lib/chunk-reload';

/**
 * Live trading when it could not be read, as learn-live-trading-v3.html draws it. Off is still said first and
 * biggest: this page must never leave a reader wondering whether trading might be on. A page file that went
 * away in a deploy keeps the app's own words and its one reload.
 */
export default function TradingError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const gone = isChunkLoadError(error);
  const [tried, setTried] = useState<string | null>(null);
  useEffect(() => {
    setTried(new Date().toISOString());
    // The app's own boundary logs the one it handles.
    if (!gone) console.error('[lyra] trading error boundary:', error.digest ?? '', error);
  }, [error, gone]);

  if (gone) return <AppErrorBoundary error={error} reset={reset} />;
  return (
    <main className="mx-auto max-w-xl space-y-[12px] px-[16px] py-[12px]">
      <PageHeader title="Live trading" sub="Switched off" backHref="/education" />
      <section className="terminal-panel rounded-panel p-4">
        <HeadlineFigure label="Live trading" value="Off" note="It stays off whatever happens here" />
      </section>
      <Notice kind="trouble" headline="The gate list could not be read just now." lines={['Lyra does not place trades.']} />
      <p className="min-h-[18px] text-xs text-ink-3">{tried ? <>Tried <LocalTime iso={tried} /></> : null}</p>
      <Action quiet wide onClick={reset}>
        Try again
      </Action>
    </main>
  );
}
