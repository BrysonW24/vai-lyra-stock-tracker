'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useDemoTour } from '@/components/DemoConversionCta';
import { SimpleSetup } from '@/components/simple/SimpleSetup';
import { CLOSE_TOUR_EVENT, OPEN_TOUR_EVENT } from '@/components/ProductTour';
import { TOUR_SEEN_KEY } from '@/lib/product-tour';
import type { SetupStatus } from '@/lib/setup-status';

const DISMISS_KEY = 'lyra.gettingStartedDismissed';

const NOBODY: SetupStatus = { signedIn: false, hasPortfolio: false, hasWatchlist: false, hasNotifications: false, profileComplete: false };

/**
 * Home's one setup row for a reader who is not signed in: "Finish setting up", with the account
 * line under it during the demo tour. It takes the place of two banners (the "New here?" card and,
 * on Home, the "You are looking around" strip). Signed-in readers get SetupChecklist instead.
 */
export function GettingStartedBanner({ status = NOBODY, waitForTour = false }: { status?: SetupStatus; waitForTour?: boolean }) {
  const demo = useDemoTour();
  const [ready, setReady] = useState(false);
  const [hidden, setHidden] = useState(false);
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

  useEffect(() => {
    try {
      setHidden(window.localStorage.getItem(DISMISS_KEY) === 'true');
    } catch {
      /* ignore */
    }
    setReady(true);
  }, []);

  function hide() {
    setHidden(true);
    try {
      window.localStorage.setItem(DISMISS_KEY, 'true');
    } catch {
      /* ignore */
    }
  }

  if (!ready || tourOpen) return null;

  const account = demo ? (
    <p className="flex flex-wrap items-center justify-between gap-x-3 border-t border-line/70 px-4 text-sm text-ink-2 first:border-t-0">
      <span>A free account keeps your setup.</span>
      <Link href="/auth/signup" className="flex min-h-11 items-center font-semibold text-blue-info">
        Create account
      </Link>
    </p>
  ) : null;

  // Putting the setup row away leaves the account line, which never had a way to be dismissed.
  if (hidden) return account ? <div className="overflow-hidden rounded-panel border border-line bg-panel">{account}</div> : null;

  return <SimpleSetup status={status} footer={account} onHide={hide} visitor={demo} />;
}
