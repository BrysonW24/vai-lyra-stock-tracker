'use client';

import { Sentences } from '@/components/Sentences';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowRight, Sparkles } from 'lucide-react';
import { isSupabaseConfigured } from '@/lib/supabase/client';

/** True while a signed-out visitor is on the demo tour of a deployment that has accounts. */
export function useDemoTour(): boolean {
  const [show, setShow] = useState(false);

  useEffect(() => {
    // Client-only (reads document.cookie) to avoid an SSR/hydration mismatch.
    const demoTour = /(?:^|;\s*)lyra_demo=1(?:;|$)/.test(document.cookie);
    setShow(isSupabaseConfigured() && demoTour);
  }, []);

  return show;
}

/**
 * Persistent demo -> account nudge, shown in the command centre while a visitor explores the
 * read-only demo tour on a CONFIGURED deployment - so someone who wandered deep into the console
 * always has the way back to signing up in front of them.
 *
 * Keyed on the lyra_demo cookie: present during the accountless tour, and the middleware clears it
 * the instant they authenticate, so this disappears the moment they have an account (no per-page
 * dismiss state needed). Their whole demo setup carries into the account on sign-up (see
 * demo-carryover), so this is a lossless "keep what you built" prompt, not a restart.
 *
 * The Solo (unconfigured) build never shows it - that build has no accounts; it uses
 * SoloUpgradeCta instead.
 */
export function DemoConversionCta() {
  const show = useDemoTour();
  // Home says it inside its one setup row (GettingStartedBanner).
  const onHome = usePathname() === '/';

  if (!show || onHome) return null;

  return (
    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-panel border border-blue/30 bg-blue-tint/50 px-3 py-2">
      <p className="flex min-w-0 items-center gap-2 text-xs text-ink-2">
        <Sparkles size={14} className="shrink-0 text-blue-info" />
        <span>
          {/* The welcome screen calls this "Look around first"; one name for it (audit V4-016). */}
          <Sentences headline="You are looking around." headlineClassName="text-ink" lines={['A free account keeps your setup.']} />
        </span>
      </p>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        <Link
          href="/auth/login"
          className="inline-flex items-center rounded-cell border border-line-strong px-2.5 py-1 max-sm:min-h-11 sm:max-xl:min-h-11 text-xs font-medium text-ink-2 transition hover:border-blue/40"
        >
          Sign in
        </Link>
        <Link
          href="/auth/signup"
          className="inline-flex items-center gap-1.5 rounded-cell bg-blue-tint px-2.5 py-1 max-sm:min-h-11 sm:max-xl:min-h-11 text-xs font-semibold text-blue-info ring-1 ring-blue/40 transition hover:brightness-125"
        >
          Create account <ArrowRight size={13} />
        </Link>
      </div>
    </div>
  );
}
