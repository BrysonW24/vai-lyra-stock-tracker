'use client';

import { Sentences } from '@/components/Sentences';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Action } from '@/components/ScreenKit';
import { usePathname } from 'next/navigation';
import { X } from 'lucide-react';
import { LOOKING_AROUND_AWAY, lookingAround, type LookingAround } from '@/lib/looking-around';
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

const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function inThisBrowser(): LookingAround {
  return lookingAround((name) => new RegExp(`(?:^|;\\s*)${name}=([^;]*)`).exec(document.cookie)?.[1], !isSupabaseConfigured());
}

/** Put away until the browser is closed. Home's setup row still carries the same invitation. */
function notNow() {
  document.cookie = `${LOOKING_AROUND_AWAY}=1; path=/; samesite=lax`;
  listeners.forEach((listener) => listener());
}

/**
 * Home carries the same invitation in its single setup row. Solo has no account door.
 *
 * `start` is the server's answer (lib/looking-around-server). It used to be worked out only after the page
 * was drawn, so the note arrived late and pushed every page down (Safari pass, 25 Dec). Now it is in the
 * first HTML for a visitor, and nothing is held for anyone else. After that the browser's own cookies
 * decide, so a page fetched before Not now was tapped does not bring the note back.
 */
export function DemoConversionCta({ start = null }: { start?: LookingAround }) {
  const show = useSyncExternalStore(subscribe, inThisBrowser, () => start);
  const pathname = usePathname() ?? '';
  const showDemo = show === 'demo';
  // Home carries the invitation in its own row. So does Portfolio on Look around, under a visitor's own holdings.
  if (!show || pathname === '/' || pathname.startsWith('/onboarding') || (showDemo && pathname === '/portfolio')) return null;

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
      {/* One tap puts it away until the browser is closed; Home's setup row still offers Set up. */}
      <button type="button" onClick={notNow} aria-label="Not now" title="Not now"
        className="grid h-11 w-11 shrink-0 place-items-center rounded-control text-ink-3 hover:bg-well hover:text-ink">
        <X aria-hidden size={18} strokeWidth={1.75} />
      </button>
    </div>
  );
}
