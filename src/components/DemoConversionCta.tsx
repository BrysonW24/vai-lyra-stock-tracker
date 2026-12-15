'use client';

import { Sentences } from '@/components/Sentences';
import { useEffect, useState } from 'react';
import { Action } from '@/components/ScreenKit';
import { usePathname } from 'next/navigation';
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

/** Home carries the same invitation in its single setup row. Solo has no account door. */
export function DemoConversionCta() {
  const showDemo = useDemoTour();
  const [showSetup, setShowSetup] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    const exploring = /(?:^|;\s*)lyra_explore=1(?:;|$)/.test(document.cookie);
    const done = /(?:^|;\s*)lyra_onboarded=1(?:;|$)/.test(document.cookie);
    setShowSetup(!isSupabaseConfigured() && exploring && !done);
  }, [pathname]);

  if ((!showDemo && !showSetup) || pathname === '/' || pathname.startsWith('/onboarding')) return null;

  return (
    <div className="mb-[12px] flex flex-wrap items-center justify-between gap-[8px] rounded-panel border border-line bg-panel px-[12px] py-[8px]">
      <div className="min-w-[128px] flex-1 text-sub text-ink-2">
        <Sentences headline="You are looking around." headlineClassName="font-medium text-ink"
          lines={showDemo ? ['A free account keeps your setup.'] : ['Set up Lyra on this device.']} />
      </div>
      <Action quiet={pathname.startsWith('/tickers/')} href={showDemo ? '/auth/signup' : '/onboarding'}
        className="ml-auto min-h-[44px] max-sm:min-h-11">
        {showDemo ? 'Create account' : 'Set up'}
      </Action>
    </div>
  );
}
