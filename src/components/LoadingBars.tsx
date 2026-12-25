import type { ReactNode } from 'react';
import { SKELETON } from '@/components/phone/Figure';

/**
 * The kit's grey bars inside a page that is already open: its header and menus are real, and only the part an
 * outside source still owes is grey. The whole-page version is src/app/loading.tsx.
 */
export function LoadingBar({ className }: { className: string }) {
  return <span aria-hidden data-skeleton className={`block max-w-full ${SKELETON} ${className}`} />;
}

/** The one line that says what is being read, over the bars that hold its place. */
export function LoadingPart({ words, children }: { words: string; children: ReactNode }) {
  return (
    <div aria-busy="true" data-testid="loading-part" className="grid min-w-0 gap-[12px]">
      <p role="status" className="text-sub text-ink-2">{words}</p>
      {children}
    </div>
  );
}
