'use client';

import { useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { useDemoTour } from '@/components/DemoConversionCta';
import { CONTINUE_BASICS, SimpleSetup } from '@/components/simple/SimpleSetup';
import { TourAccountWords } from '@/components/simple/TourHome';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { loadOnboardingSummary, ONBOARDING_SUMMARY_CHANGED_EVENT } from '@/lib/onboarding-summary';
import type { TourShown } from '@/lib/looking-around';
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

const onSetupChange = (changed: () => void) => {
  window.addEventListener(ONBOARDING_SUMMARY_CHANGED_EVENT, changed);
  return () => window.removeEventListener(ONBOARDING_SUMMARY_CHANGED_EVENT, changed);
};

/** As text, so the same answers are the same value to React. */
function readReader(key: string): string {
  let hidden = false;
  try {
    hidden = window.localStorage.getItem(key) === 'true';
  } catch {
    /* ignore */
  }
  const answers = loadOnboardingSummary();
  return JSON.stringify({ onboarded: Boolean(answers?.onboarded), neverTraded: answers?.tradedBefore === 'no', hidden } satisfies Reader);
}

/** What this device knows about the reader. Null in the page the server sends, and while the app takes that page over. */
function useReader(signedIn: boolean): [Reader | null, () => void] {
  const key = signedIn ? SIGNED_IN_DISMISS_KEY : DISMISS_KEY;
  const kept = useSyncExternalStore(onSetupChange, () => readReader(key), () => null);
  // Put away in this visit, also when the browser will not keep it.
  const [putAway, setPutAway] = useState(false);
  const reader = useMemo(() => (kept === null ? null : (JSON.parse(kept) as Reader)), [kept]);

  function hide() {
    setPutAway(true);
    try {
      window.localStorage.setItem(key, 'true');
    } catch {
      /* ignore */
    }
  }

  return [reader && putAway ? { ...reader, hidden: true } : reader, hide];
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

const NEW_TO_TRADING = { label: 'New to trading: start here', href: '/education?track=beginner' };

/** The basics on their own, for a Solo reader who has set up and never traded. */
function BasicsRow({ onHide, ...marks }: { onHide: () => void; 'data-setup-if'?: string; 'data-setup-unless'?: string }) {
  return (
    <div {...marks} className="flex items-center justify-between gap-3 rounded-panel border border-line bg-panel px-4">
      <Link href={CONTINUE_BASICS.href} className="flex min-h-11 items-center text-sm font-medium text-ink-title underline-offset-2 hover:underline">
        {CONTINUE_BASICS.label}
      </Link>
      <button type="button" onClick={onHide} className="min-h-11 px-1 text-sm text-ink-3 underline-offset-2 hover:underline">
        Hide this
      </button>
    </div>
  );
}

/**
 * Home's one setup row, "Finish setting up", for everyone. During the demo tour it carries the
 * account line under it. Signed in, it counts the account and takes the old checklist's place.
 *
 * It is in the page the server sends, in its place under Your book and under the quick tour, so nothing on Home moves
 * when the app starts or the tour closes. Until the browser has been read it is drawn for someone new, with marks that
 * hide it before the first paint for whoever put it away or finished it (lib/setup-first-draw).
 */
export function GettingStartedBanner({ status = NOBODY, visitor = false, tour }: { status?: SetupStatus; /** The server saw a visitor on the tour. */ visitor?: boolean; /** Look around's Home, and what it opened on. */ tour?: TourShown }) {
  const demo = useDemoTour(visitor);
  const [reader, hide] = useReader(status.signedIn);

  if (status.signedIn) {
    return reader?.hidden ? null : <SimpleSetup status={status} onHide={hide} />;
  }

  const account = demo ? (
    <p className="flex flex-wrap items-center justify-between gap-x-3 border-t border-line/70 px-4 text-sm text-ink-2 first:border-t-0">
      <span>{tour ? <TourAccountWords start={tour} /> : 'A free account keeps your setup.'}</span>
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

  if (!reader) {
    return (
      <>
        {isSupabaseConfigured() ? null : <BasicsRow onHide={hide} data-setup-if="basics" data-setup-unless="away" />}
        <SimpleSetup status={status} footer={account} onHide={hide} visitor={demo} guide={NEW_TO_TRADING} />
      </>
    );
  }

  const guide = !reader.onboarded ? NEW_TO_TRADING : reader.neverTraded ? CONTINUE_BASICS : undefined;

  // A Solo reader who has set up gets nothing at the top, except the basics if they are new to trading.
  if (!rowIsDue(reader)) return guide && !reader.hidden ? <BasicsRow onHide={hide} /> : null;

  // Putting the setup row away leaves the account line, which never had a way to be dismissed.
  if (reader.hidden) return account ? <div className="overflow-hidden rounded-panel border border-line bg-panel">{account}</div> : null;

  return (
    <>
      {null}
      <SimpleSetup status={status} footer={account} onHide={hide} visitor={demo} guide={guide} />
    </>
  );
}
