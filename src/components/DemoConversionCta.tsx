'use client';

import { Sentences } from '@/components/Sentences';
import { useEffect, useState } from 'react';
import { Action } from '@/components/ScreenKit';
import { usePathname } from 'next/navigation';
import { X } from 'lucide-react';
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

  // Home carries the invitation in its own row. So does Portfolio on Look around, under a visitor's own holdings.
  if (away || (!showDemo && !showSetup) || pathname === '/' || pathname.startsWith('/onboarding') || (showDemo && pathname === '/portfolio')) return null;

  const notNow = () => {
    try {
      window.sessionStorage.setItem(PUT_AWAY, '1');
    } catch {
      /* private mode: it still goes for this page */
    }
    setAway(true);
  };

  return (
    // At 375 the walk (17 Dec) found two text buttons squeezed the words into four lines, about 100px. On a
    // phone it is now one line, Set up, and a 44px close: about 60px. The second sentence shows from 640 up.
    <div className="mb-[12px] flex items-center gap-[8px] rounded-panel border border-line bg-panel py-[8px] pl-[12px] pr-[4px]">
      <div className="min-w-0 flex-1 text-sub text-ink-2">
        <Sentences headline="You are looking around." headlineClassName="font-medium text-ink"
          lines={[<span key="why" className="max-sm:hidden">{showDemo ? 'A free account keeps your setup.' : 'Set up Lyra on this device.'}</span>]} />
      </div>
      {/* Quiet on every page, as it already was on the ticker page: a page's own primary is the
          screen's one gradient (walk 20 Dec: profile, AI, notifications, a small company and a listing
          showed two). */}
      <Action quiet href={showDemo ? '/auth/signup' : '/onboarding'}
        className="min-h-[44px] shrink-0 max-sm:min-h-11">
        {showDemo ? 'Create account' : 'Set up'}
      </Action>
      {/* One tap puts it away for the session; Home's setup row still offers Set up. */}
      <button type="button" onClick={notNow} aria-label="Not now" title="Not now"
        className="grid h-11 w-11 shrink-0 place-items-center rounded-control text-ink-3 hover:bg-well hover:text-ink">
        <X aria-hidden size={18} strokeWidth={1.75} />
      </button>
    </div>
  );
}
