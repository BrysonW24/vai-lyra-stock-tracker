'use client';

import { useEffect, useRef, useState } from 'react';
import { useDemoTour } from '@/components/DemoConversionCta';
import { accountSave } from '@/lib/account-save';
import { addLocalWatchItem, loadLocalWatchlist, WATCHLIST_CHANGED_EVENT } from '@/lib/local-watchlist';
import type { DashboardData } from '@/types/scanner';

const onLocalList = (symbol: string) => loadLocalWatchlist().some((item) => item.symbol.toUpperCase() === symbol);

/**
 * One tap that puts a name on the reader's watchlist, for any page that offers it. An account saves
 * to the account; a build with no database (Solo) keeps the list on this device, as the Watchlist's
 * own add line does. So does a visitor on Look around, who has no account to save to: the name goes on
 * the same device list their Watchlist shows. `onAccountList` is what the server read; a device list is
 * read here, because the server cannot see it.
 *
 * Once the name is added the page swaps its button for a link to the list, which takes the button out
 * from under a keyboard or a screen reader (Lyra-walk, 21 Dec). So the page wraps the button and the
 * link in `place`, and draws `said` in a status line: focus follows from the button to the link, and
 * the add is said aloud. A name that was already on the list says nothing.
 */
export function useWatchlistAdd(symbol: string, onAccountList: boolean, mode: DashboardData['mode']) {
  const upper = symbol.toUpperCase();
  const onTour = useDemoTour();
  const onAccount = mode === 'supabase' && !onTour;
  const [watching, setWatching] = useState(onAccountList);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const place = useRef<HTMLDivElement>(null);
  const [added, setAdded] = useState(false);
  // Focus goes to the link only when it was on the button: a tap made from elsewhere leaves it alone.
  const follow = useRef(false);

  useEffect(() => {
    if (!added || !follow.current) return;
    follow.current = false;
    place.current?.querySelector<HTMLElement>('a[href="/watchlist"]')?.focus();
  }, [added]);

  useEffect(() => {
    if (onAccount) return;
    const read = () => setWatching(onLocalList(upper));
    read();
    window.addEventListener(WATCHLIST_CHANGED_EVENT, read);
    return () => window.removeEventListener(WATCHLIST_CHANGED_EVENT, read);
  }, [onAccount, upper]);

  async function add() {
    // Read before the button is switched off for the save, which can drop focus from it.
    follow.current = !!place.current?.contains(document.activeElement);
    setBusy(true);
    setProblem(null);
    try {
      const save = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbol: upper }),
      };
      const response = await (onTour ? accountSave('/api/watchlist', save, 'device') : accountSave('/api/watchlist', save));
      const result = (await response.json()) as { ok: boolean; demo?: boolean; error?: string };
      if (result.ok) {
        setWatching(true);
        setAdded(true);
        return;
      }
      if (!result.demo) {
        setProblem(result.error || `${upper} was not added just now.`);
        return;
      }
      // No database, or no account: the device list. A name already on it keeps its level; it is not saved over.
      if (onLocalList(upper) || addLocalWatchItem({ symbol: upper })) {
        setWatching(true);
        setAdded(true);
        return;
      }
      setProblem('This device would not save it.');
    } catch {
      setProblem(`${upper} was not added just now.`);
    } finally {
      setBusy(false);
    }
  }

  return { watching, busy, problem, add, place, said: added ? `${upper} is on your watchlist.` : '' };
}
