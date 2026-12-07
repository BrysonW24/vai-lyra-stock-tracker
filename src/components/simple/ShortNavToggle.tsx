'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { SHORT_NAV_COOKIE, VIEW_MODE_MAX_AGE } from '@/lib/view-mode';

/** The "Short navigation" setting. Off until the reader turns it on. */
export function ShortNavToggle({ on }: { on: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [checked, setChecked] = useState(on);

  function set(next: boolean) {
    setChecked(next);
    document.cookie = `${SHORT_NAV_COOKIE}=${next ? '1' : '0'}; path=/; max-age=${VIEW_MODE_MAX_AGE}; SameSite=Lax`;
    startTransition(() => router.refresh());
  }

  return (
    <label className={`flex min-h-[44px] cursor-pointer items-start gap-2.5 ${pending ? 'opacity-70' : ''}`}>
      <input type="checkbox" checked={checked} onChange={(e) => set(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-accent" />
      <span>
        <span className="block text-sm text-ink">Short navigation</span>
        <span className="block text-[11px] leading-4 text-ink-3">
          Today, Portfolio, Watchlist and Ask, with every other page under Research. Used in Simple view.
        </span>
      </span>
    </label>
  );
}
