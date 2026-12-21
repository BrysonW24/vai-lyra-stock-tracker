'use client';

import { useEffect, useState } from 'react';
import { accountSave } from '@/lib/account-save';
import { addLocalWatchItem, loadLocalWatchlist, WATCHLIST_CHANGED_EVENT } from '@/lib/local-watchlist';
import type { DashboardData } from '@/types/scanner';

const onLocalList = (symbol: string) => loadLocalWatchlist().some((item) => item.symbol.toUpperCase() === symbol);

/**
 * One tap that puts a name on the reader's watchlist, for any page that offers it. An account saves
 * to the account; a build with no database (Solo) keeps the list on this device, as the Watchlist's
 * own add line does. `onAccountList` is what the server read; a device list is read here, because the
 * server cannot see it.
 */
export function useWatchlistAdd(symbol: string, onAccountList: boolean, mode: DashboardData['mode']) {
  const upper = symbol.toUpperCase();
  const [watching, setWatching] = useState(onAccountList);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (mode === 'supabase') return;
    const read = () => setWatching(onLocalList(upper));
    read();
    window.addEventListener(WATCHLIST_CHANGED_EVENT, read);
    return () => window.removeEventListener(WATCHLIST_CHANGED_EVENT, read);
  }, [mode, upper]);

  async function add() {
    setBusy(true);
    setProblem(null);
    try {
      const response = await accountSave('/api/watchlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbol: upper }),
      });
      const result = (await response.json()) as { ok: boolean; demo?: boolean; error?: string };
      if (result.ok) {
        setWatching(true);
        return;
      }
      if (!result.demo) {
        setProblem(result.error || `${upper} was not added just now.`);
        return;
      }
      // No database: the device list. A name already on it keeps its level; it is not saved over.
      if (onLocalList(upper) || addLocalWatchItem({ symbol: upper })) {
        setWatching(true);
        return;
      }
      setProblem('This device would not save it.');
    } catch {
      setProblem(`${upper} was not added just now.`);
    } finally {
      setBusy(false);
    }
  }

  return { watching, busy, problem, add };
}
