'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { useDemoTour } from '@/components/DemoConversionCta';
import { SimpleSetup } from '@/components/simple/SimpleSetup';
import { CLOSE_TOUR_EVENT, OPEN_TOUR_EVENT } from '@/components/ProductTour';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { loadOnboardingSummary, ONBOARDING_SUMMARY_CHANGED_EVENT } from '@/lib/onboarding-summary';
import { TOUR_SEEN_KEY } from '@/lib/product-tour';
import type { SetupStatus } from '@/lib/setup-status';

const DISMISS_KEY = 'lyra.gettingStartedDismissed';
/** Signed in keeps the old checklist's key, so a checklist already put away stays away. */
const SIGNED_IN_DISMISS_KEY = 'lyra.setupChecklistDismissed';

const NOBODY: SetupStatus = { signedIn: false, hasPortfolio: false, hasWatchlist: false, hasNotifications: false, profileComplete: false };

interface Reader {
  onboarded: boolean;
  neverTraded: boolean;
  hidden: boolean;
}

/** What this device knows about the reader. Null until it has been read, after the first paint. */
function useReader(signedIn: boolean): [Reader | null, () => void] {
  const key = signedIn ? SIGNED_IN_DISMISS_KEY : DISMISS_KEY;
  const [reader, setReader] = useState<Reader | null>(null);

  useEffect(() => {
    const read = () => {
      let hidden = false;
      try {
        hidden = window.localStorage.getItem(key) === 'true';
      } catch {
        /* ignore */
      }
      const answers = loadOnboardingSummary();
      setReader({ onboarded: Boolean(answers?.onboarded), neverTraded: answers?.tradedBefore === 'no', hidden });
    };
    read();
    window.addEventListener(ONBOARDING_SUMMARY_CHANGED_EVENT, read);
    return () => window.removeEventListener(ONBOARDING_SUMMARY_CHANGED_EVENT, read);
  }, [key]);

  function hide() {
    setReader((now) => (now ? { ...now, hidden: true } : now));
    try {
      window.localStorage.setItem(key, 'true');
    } catch {
      /* ignore */
    }
  }

  return [reader, hide];
}

/** The top of Home has the row for a visitor to a Lyra with accounts, and for a Solo reader not yet set up. */
const rowIsDue = (reader: Reader) => isSupabaseConfigured() || !reader.onboarded;

/**
 * The same setup row can be added to Home in Customise. It draws there only when the top of Home
 * is not already showing it, so a reader never has two.
 */
export function WhenNoTopRow({ children, signedIn = false }: { children: ReactNode; signedIn?: boolean }) {
  const [reader] = useReader(signedIn);
  if (!reader || ((signedIn || rowIsDue(reader)) && !reader.hidden)) return null;
  return <>{children}</>;
}

/**
 * Home's one setup row, "Finish setting up", for everyone. During the demo tour it carries the
 * account line under it. Signed in, it counts the account and takes the old checklist's place.
 */
export function GettingStartedBanner({ status = NOBODY, waitForTour = false }: { status?: SetupStatus; waitForTour?: boolean }) {
  const demo = useDemoTour();
  const [reader, hide] = useReader(status.signedIn);
  const [tourOpen, setTourOpen] = useState(false);

  useEffect(() => {
    if (!waitForTour) return;
    const onTourOpen = () => setTourOpen(true);
    const onTourClose = () => setTourOpen(false);
    window.addEventListener(OPEN_TOUR_EVENT + ':shown', onTourOpen);
    window.addEventListener(CLOSE_TOUR_EVENT, onTourClose);
    try {
      setTourOpen(window.localStorage.getItem(TOUR_SEEN_KEY) !== 'true');
    } catch {
      setTourOpen(false);
    }
    return () => {
      window.removeEventListener(OPEN_TOUR_EVENT + ':shown', onTourOpen);
      window.removeEventListener(CLOSE_TOUR_EVENT, onTourClose);
    };
  }, [waitForTour]);

  if (!reader || tourOpen) return null;

  if (status.signedIn) {
    return reader.hidden ? null : <SimpleSetup status={status} onHide={hide} />;
  }

  const guide = !reader.onboarded
    ? { label: 'New to trading: start here', href: '/education?track=beginner' }
    : reader.neverTraded
      ? { label: 'Continue the basics', href: '/education?track=beginner' }
      : undefined;

  const account = demo ? (
    <p className="flex flex-wrap items-center justify-between gap-x-3 border-t border-line/70 px-4 text-sm text-ink-2 first:border-t-0">
      <span>A free account keeps your setup.</span>
      <span className="flex gap-x-4">
        <Link href="/auth/login" className="flex min-h-11 items-center font-medium text-ink-2">
          Sign in
        </Link>
        <Link href="/auth/signup" className="flex min-h-11 items-center font-semibold text-blue-info">
          Create account
        </Link>
      </span>
    </p>
  ) : null;

  // A Solo reader who has set up gets nothing at the top, except the basics if they are new to trading.
  if (!rowIsDue(reader)) {
    return guide && !reader.hidden ? (
      <div className="flex items-center justify-between gap-3 rounded-panel border border-line bg-panel px-4">
        <Link href={guide.href} className="flex min-h-11 items-center text-sm font-medium text-ink-title underline-offset-2 hover:underline">
          {guide.label}
        </Link>
        <button type="button" onClick={hide} className="min-h-11 px-1 text-sm text-ink-3 underline-offset-2 hover:underline">
          Hide this
        </button>
      </div>
    ) : null;
  }

  // Putting the setup row away leaves the account line, which never had a way to be dismissed.
  if (reader.hidden) return account ? <div className="overflow-hidden rounded-panel border border-line bg-panel">{account}</div> : null;

  return <SimpleSetup status={status} footer={account} onHide={hide} visitor={demo} guide={guide} />;
}
