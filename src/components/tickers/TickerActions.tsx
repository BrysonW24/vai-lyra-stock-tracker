'use client';

import { Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Action, ICON } from '@/components/ScreenKit';
import { accountSave } from '@/lib/account-save';
import { addLocalWatchItem, loadLocalWatchlist, WATCHLIST_CHANGED_EVENT } from '@/lib/local-watchlist';
import type { TickerPageMode } from '@/lib/ticker-screen';

const onLocalList = (symbol: string) => loadLocalWatchlist().some((item) => item.symbol.toUpperCase() === symbol);

/**
 * The ticker page's two buttons (mockups/ticker.html): "Add to watchlist", the page's one gradient,
 * and the quiet "Log a trade". Once the name is on the watchlist the first becomes the quiet "On your
 * watchlist", and nothing on the page is gradient. An account saves to the account; a build with no
 * database (Solo) keeps the list on this device, as the Watchlist's own add line does.
 */
export function TickerActions({ symbol, watching: onAccountList, mode }: { symbol: string; watching: boolean; mode: TickerPageMode }) {
  const upper = symbol.toUpperCase();
  const [watching, setWatching] = useState(onAccountList);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // A list kept on the device is read here: the server cannot see it.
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

  return (
    <div className="flex flex-wrap items-center gap-[8px]" data-testid="ticker-actions">
      {watching ? (
        <Action quiet href="/watchlist" className="flex-1">
          On your watchlist
        </Action>
      ) : (
        <Action onClick={add} disabled={busy} className="flex-1">
          <Plus aria-hidden size={ICON.small} strokeWidth={ICON.stroke} />
          Add to watchlist
        </Action>
      )}
      <Action quiet href="/trades">
        Log a trade
      </Action>
      {problem ? (
        <p role="alert" className="w-full text-sm text-negative">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
