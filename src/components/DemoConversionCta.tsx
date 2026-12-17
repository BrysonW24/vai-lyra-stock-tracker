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

/** Put away for this browser session with Not now. Home's setup row still carries the same invitation. */
const PUT_AWAY = 'lyra.looking-around.put-away';

function putAway(): boolean {
  try {
    return window.sessionStorage.getItem(PUT_AWAY) === '1';
  } catch {
    return false;
  }
}

/** Home carries the same invitation in its single setup row. Solo has no account door. */
export function DemoConversionCta() {
  const showDemo = useDemoTour();
  const [showSetup, setShowSetup] = useState(false);
  const [away, setAway] = useState(false);
  const pathname = usePathname();

  useEffect(() => setAway(putAway()), [pathname]);

  useEffect(() => {
    const exploring = /(?:^|;\s*)lyra_explore=1(?:;|$)/.test(document.cookie);
    const done = /(?:^|;\s*)lyra_onboarded=1(?:;|$)/.test(document.cookie);
    setShowSetup(!isSupabaseConfigured() && exploring && !done);
  }, [pathname]);

  if (away || (!showDemo && !showSetup) || pathname === '/' || pathname.startsWith('/onboarding')) return null;

  const notNow = () => {
    try {
      window.sessionStorage.setItem(PUT_AWAY, '1');
    } catch {
      /* private mode: it still goes for this page */
    }
    setAway(true);
  };

  return (
    <div className="mb-[12px] flex flex-wrap items-center justify-between gap-[8px] rounded-panel border border-line bg-panel px-[12px] py-[8px]">
      <div className="min-w-[128px] flex-1 text-sub text-ink-2">
        <Sentences headline="You are looking around." headlineClassName="font-medium text-ink"
          lines={showDemo ? ['A free account keeps your setup.'] : ['Set up Lyra on this device.']} />
      </div>
      <div className="ml-auto flex items-center gap-[8px]">
        {/* On every route it cost about 60px of the first screen (Lyra-walk, 17 Dec): one tap puts it away. */}
        <button type="button" onClick={notNow} className="min-h-[44px] rounded-control px-[12px] text-sub font-medium text-ink-2 hover:bg-well hover:text-ink">
          Not now
        </button>
        <Action quiet={pathname.startsWith('/tickers/')} href={showDemo ? '/auth/signup' : '/onboarding'}
          className="min-h-[44px] max-sm:min-h-11">
          {showDemo ? 'Create account' : 'Set up'}
        </Action>
      </div>
    </div>
  );
}
