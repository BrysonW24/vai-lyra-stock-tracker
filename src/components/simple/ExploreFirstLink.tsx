'use client';

import type { ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { isSupabaseConfigured } from '@/lib/supabase/client';

/**
 * "Look around first" - the deferred-onboarding door.
 *
 * Onboarding used to be a wall: nothing in the app opened until all ten beats were done.
 * The founder's call (2026-09-09) was to stop front-loading it - let people see the thing,
 * then offer the questions. This sets the explore cookie the middleware honours and drops
 * the visitor on the calm home page, where Simple view's checklist carries the beats.
 *
 * Nothing is skipped or lost: each beat still deep-links back into the real onboarding,
 * saves to the account, and ticks off when the underlying data actually exists.
 */
export function ExploreFirstLink({
  className,
  label = 'Look around first',
  children,
}: {
  className?: string;
  /** The landing page draws it as "Look around". */
  label?: string;
  /** A drawn door (picture, name and sub line) in place of the plain label. */
  children?: ReactNode;
}) {
  const router = useRouter();
  // The cookie is read only by the unconfigured (Solo/demo) middleware branch. On a configured site it
  // does nothing and the visitor is sent straight back to /welcome, so the door is not drawn there:
  // "Look around first" on that site is a normal link to /api/demo.
  if (isSupabaseConfigured()) return null;
  return (
    <button
      type="button"
      onClick={() => {
        document.cookie = 'lyra_explore=1; path=/; max-age=31536000; samesite=lax';
        router.push('/');
      }}
      className={
        className ??
        'inline-flex min-h-[44px] items-center justify-center rounded-control border border-line-strong bg-panel px-[16px] text-body font-medium text-ink'
      }
    >
      {children ?? label}
    </button>
  );
}
