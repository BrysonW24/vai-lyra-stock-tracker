'use client';

import { useEffect } from 'react';
import AppErrorBoundary from '@/app/error';
import { Action, Notice } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { isChunkLoadError } from '@/lib/chunk-reload';

/**
 * The lessons when the page did not load. What a reader has done is on their device and not on this page, so it is
 * safe and the notice says so. A page file that went away in a deploy keeps the app's own words and its one reload.
 */
export default function LessonsError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const gone = isChunkLoadError(error);
  useEffect(() => {
    // The app's own boundary logs the one it handles.
    if (!gone) console.error('[lyra] lessons error boundary:', error.digest ?? '', error);
  }, [error, gone]);

  if (gone) return <AppErrorBoundary error={error} reset={reset} />;
  return (
    <main className="mx-auto max-w-xl space-y-[12px] px-[16px] py-[12px]">
      <PageHeader title="Lessons" backHref="/education" />
      <Notice kind="trouble" headline="The lessons did not load." lines={['What you have done is kept.']} />
      <Action quiet wide onClick={reset}>
        Try again
      </Action>
    </main>
  );
}
