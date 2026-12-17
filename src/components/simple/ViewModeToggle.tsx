'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import { LayoutGrid, Rows3 } from 'lucide-react';
import { Chips } from '@/components/ScreenKitForms';
import { VIEW_HINT_SLOT_ID, VIEW_MODE_COOKIE, VIEW_MODE_MAX_AGE, type ViewMode } from '@/lib/view-mode';

/**
 * The one switch between the calm front door and the full desk.
 *
 * Writes a cookie (not localStorage) so the SERVER renders the right shell next paint -
 * no flash of the dense app before the simple one arrives. router.refresh() re-runs the
 * server components in place, so the swap costs no full page load.
 */
/** Set once the reader has closed the one-time note under the switch (audit V4-035). */
export const VIEW_HINT_SEEN_KEY = 'lyra.viewModeHintSeen';
export { VIEW_HINT_SLOT_ID };

/**
 * `chips` draws the kit's two chips (Simple, Full) for Account > Appearance, in place of the header's
 * small switch. Both write the same cookie.
 */
export function ViewModeToggle({ mode, hint = true, chips = false }: { mode: ViewMode; hint?: boolean; chips?: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [optimistic, setOptimistic] = useState<ViewMode>(mode);
  // The header and the settings page each draw one; follow the server's answer after a refresh.
  useEffect(() => setOptimistic(mode), [mode]);
  // A one-time note saying what each view holds, read after mount so the server render matches.
  const [showHint, setShowHint] = useState(false);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!hint) return;
    setSlot(document.getElementById(VIEW_HINT_SLOT_ID));
    try {
      setShowHint(window.localStorage.getItem(VIEW_HINT_SEEN_KEY) !== '1');
    } catch {
      setShowHint(false);
    }
  }, [hint]);
  const closeHint = () => {
    setShowHint(false);
    try {
      window.localStorage.setItem(VIEW_HINT_SEEN_KEY, '1');
    } catch {
      // Private mode: the note closes for this visit only.
    }
  };

  function set(next: ViewMode) {
    if (next === optimistic) return;
    setOptimistic(next);
    if (showHint) closeHint();
    // SameSite=Lax so the choice survives a normal navigation back into the app.
    document.cookie = `${VIEW_MODE_COOKIE}=${next}; path=/; max-age=${VIEW_MODE_MAX_AGE}; SameSite=Lax`;
    startTransition(() => router.refresh());
  }

  if (chips) {
    return (
      <span className={pending ? 'opacity-70' : undefined}>
        <Chips
          label="View"
          value={optimistic}
          onChange={set}
          options={[
            { value: 'simple', label: 'Simple' },
            { value: 'full', label: 'Full' },
          ]}
        />
      </span>
    );
  }

  const note = (place: string) => (
    <div role="note" className={`rounded-cell border border-line-strong bg-panel p-3 text-left ${place}`}>
      <p className="text-xs leading-relaxed text-ink-2">
        <span className="font-semibold text-ink-title">Simple</span> shows the essentials.{' '}
        <span className="font-semibold text-ink-title">Full</span> adds every research page, the detailed tables and a menu bar you can arrange. Switch any time.
      </p>
      <button
        type="button"
        onClick={closeHint}
        className="mt-2 inline-flex min-h-11 items-center rounded-cell border border-line-strong px-3 text-xs font-medium text-ink sm:min-h-0 sm:py-1.5 [@media(pointer:coarse)]:min-h-11"
      >
        Got it
      </button>
    </div>
  );

  return (
    <span className="relative inline-flex shrink-0">
    <div
      className="inline-flex shrink-0 items-center rounded-full border border-line-strong bg-panel p-0.5"
      role="group"
      aria-label="View density"
    >
      <button
        type="button"
        onClick={() => set('simple')}
        aria-pressed={optimistic === 'simple'}
        title="Simple view - the calm essentials"
        className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium transition max-sm:min-h-11 max-sm:px-3 max-sm:text-xs [@media(pointer:coarse)]:min-h-11 ${
          optimistic === 'simple' ? 'bg-accent-tint text-accent' : 'text-ink-3 hover:text-ink'
        } ${pending ? 'opacity-70' : ''}`}
      >
        <Rows3 size={12} /> Simple
      </button>
      <button
        type="button"
        onClick={() => set('full')}
        aria-pressed={optimistic === 'full'}
        title="Full view - adds every research page, the detailed tables and a menu bar you can arrange"
        className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium transition max-sm:min-h-11 max-sm:px-3 max-sm:text-xs [@media(pointer:coarse)]:min-h-11 ${
          optimistic === 'full' ? 'bg-accent-tint text-accent' : 'text-ink-3 hover:text-ink'
        } ${pending ? 'opacity-70' : ''}`}
      >
        <LayoutGrid size={12} /> Full
      </button>
    </div>
    {showHint && !slot && note('absolute right-0 top-full z-50 mt-2 w-64 shadow-xl')}
    {showHint && slot ? createPortal(note('mt-2 max-w-xl'), slot) : null}
    </span>
  );
}
