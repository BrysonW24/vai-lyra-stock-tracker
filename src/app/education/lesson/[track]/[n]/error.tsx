'use client';

import { useEffect } from 'react';
import AppErrorBoundary from '@/app/error';
import { Action, Notice } from '@/components/ScreenKit';
import { LessonHead } from '@/components/education/LessonHead';
import { isChunkLoadError } from '@/lib/chunk-reload';

/**
 * A lesson that did not load (learn-lesson-visuals-1-9-b-v3.html): its name, what is kept, and Try again. A page file
 * that went away in a deploy keeps the app's own words and its one reload.
 */
export default function LessonError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const gone = isChunkLoadError(error);
  useEffect(() => {
    // The app's own boundary logs the one it handles.
    if (!gone) console.error('[lyra] lesson error boundary:', error.digest ?? '', error);
  }, [error, gone]);

  if (gone) return <AppErrorBoundary error={error} reset={reset} />;
  return (
    <main className="mx-auto grid max-w-xl gap-[12px] px-[16px] py-[12px]">
      <LessonHead />
      <Notice kind="trouble" headline="This lesson did not load." lines={['Your place is kept.']} />
      <Action quiet wide onClick={reset}>
        Try again
      </Action>
    </main>
  );
}
