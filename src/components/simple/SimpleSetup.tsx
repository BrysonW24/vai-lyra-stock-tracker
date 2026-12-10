'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Check, ArrowRight, ChevronDown } from 'lucide-react';
import type { SetupStatus } from '@/lib/setup-status';
import { loadLocalHoldings, PORTFOLIO_CHANGED_EVENT } from '@/lib/local-portfolio';
import { loadLocalWatchlist, WATCHLIST_CHANGED_EVENT } from '@/lib/local-watchlist';
import { loadOnboardingSummary, ONBOARDING_SUMMARY_CHANGED_EVENT } from '@/lib/onboarding-summary';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { SKELETON } from '@/components/phone/Figure';

/**
 * Progressive setup - onboarding AFTER the look around, not before it.
 *
 * The old flow front-loaded ten beats before the app unlocked. The founder's call
 * (2026-09-09): "we don't necessarily have to front load everything... offer the option
 * to do it once they've had a look around". The beats themselves stay exactly as they
 * are - they are good - but they become resumable rows here, each deep-linking into its
 * own beat and returning home.
 *
 * Truth comes from getSetupStatus() (real per-user DB state), with Solo's browser-local
 * book layered on top: Solo has no Supabase, so the server read is empty there and a
 * Solo user who HAS added holdings must still see that row ticked.
 */

export function SimpleSetup({ status }: { status: SetupStatus }) {
  // Solo has no backend to send anything from, so it must not offer alerts.
  const soloMode = !isSupabaseConfigured();
  const [local, setLocal] = useState<{ holdings: number; watch: number; profile: boolean } | null>(null);
  useEffect(() => {
    const sync = () => {
      const answers = loadOnboardingSummary();
      setLocal({
        holdings: loadLocalHoldings().length,
        watch: loadLocalWatchlist().length,
        profile: Boolean(answers && (answers.experienceLevel || answers.riskComfort || answers.tradedBefore === 'no')),
      });
    };
    sync();
    window.addEventListener(ONBOARDING_SUMMARY_CHANGED_EVENT, sync);
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, sync);
    window.addEventListener(WATCHLIST_CHANGED_EVENT, sync);
    return () => {
      window.removeEventListener(ONBOARDING_SUMMARY_CHANGED_EVENT, sync);
      window.removeEventListener(PORTFOLIO_CHANGED_EVENT, sync);
      window.removeEventListener(WATCHLIST_CHANGED_EVENT, sync);
    };
  }, []);

  const items = [
    {
      id: 'holdings',
      label: 'Add what you own',
      why: 'Lyra reads your actual positions instead of guessing.',
      href: '/onboarding?beat=holdings&only=1',
      done: status.hasPortfolio || (local?.holdings ?? 0) > 0,
    },
    {
      id: 'watchlist',
      label: 'Add names to watch',
      why: soloMode ? 'Lyra scores them next to what you own.' : 'You get told when one of them sets up.',
      href: '/onboarding?beat=watchlist&only=1',
      done: status.hasWatchlist || (local?.watch ?? 0) > 0,
    },
    {
      id: 'profile',
      label: 'Set your goal and risk',
      why: 'Tunes every read to the way you actually invest.',
      href: '/onboarding?beat=profile&only=1',
      done: status.profileComplete || (soloMode && Boolean(local?.profile)),
    },
    {
      id: 'alerts',
      label: 'Turn on alerts',
      why: 'Nothing worth acting on waits for you to open the app.',
      href: '/account/notifications',
      done: status.hasNotifications,
    },
  ].filter((i) => !soloMode || i.id !== 'alerts');

  const doneCount = items.filter((i) => i.done).length;
  // Solo keeps the answers in this browser. Until they have been read, a count would say
  // "0 of 3 done" to someone who finished setup long ago (phone standard 3a).
  if (soloMode && local === null) {
    return (
      <div aria-busy="true" className="flex min-h-11 items-center justify-between gap-3 rounded-panel border border-line px-4">
        <span data-skeleton className={`block h-4 w-32 ${SKELETON}`} />
        <span data-skeleton className={`block h-3 w-16 ${SKELETON}`} />
        <span className="sr-only">Loading</span>
      </div>
    );
  }
  // Fully set up: the block disappears rather than lingering as a green wall.
  if (doneCount === items.length) return null;

  // One line until the reader opens it: the home page leads with the market, not with admin.
  return (
    <details className="group overflow-hidden rounded-panel border border-accent-border/50 bg-accent-tint/40">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 [&::-webkit-details-marker]:hidden">
        <span className="text-base font-semibold text-ink-title">Finish setting up</span>
        <span className="flex shrink-0 items-center gap-2 text-ink-2">
          <span className="font-mono text-xs tabular-nums">
            {doneCount} of {items.length} done
          </span>
          <ChevronDown size={16} aria-hidden className="transition-transform group-open:rotate-180" />
        </span>
      </summary>
      <p className="border-t border-line/70 px-4 pt-3 text-sm leading-relaxed text-ink-2">
        None of this is required. Each one takes about a minute and makes every read yours.
      </p>

      <ul className="mt-3 divide-y divide-line/70 border-t border-line/70">
        {items.map((item) => (
          <li key={item.id}>
            {item.done ? (
              <div className="flex min-h-11 items-center gap-3 px-4 py-2.5">
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full border border-positive/50 bg-positive-tint text-positive">
                  <Check size={12} strokeWidth={3} aria-hidden />
                </span>
                <span className="text-base text-ink-3 line-through decoration-ink-dim/60">{item.label}</span>
                <span className="sr-only">done</span>
              </div>
            ) : (
              <Link href={item.href} className="flex min-h-11 items-center gap-3 px-4 py-2.5 transition hover:bg-panel/60">
                <span className="h-5 w-5 shrink-0 rounded-full border border-line-strong bg-panel" />
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-medium text-ink-title">{item.label}</span>
                  <span className="block text-sm leading-snug text-ink-2">{item.why}</span>
                </span>
                <ArrowRight size={16} className="shrink-0 text-ink-3" aria-hidden />
              </Link>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}
