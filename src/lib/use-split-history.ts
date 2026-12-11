'use client';

/** Split history for the names on screen, as the level readers want it. Sends symbols only. */
import { useCallback, useEffect, useState } from 'react';
import type { SplitHistory } from '@/lib/level-splits';
import { holdingsKey, requestHoldingActions, type ActionsBySymbol } from '@/lib/request-holding-actions';

/** The route answers this many names at a time. */
const BATCH = 30;

export function useSplitHistory(symbols: string[]): (symbol: string) => SplitHistory {
  const key = holdingsKey(symbols.map((symbol) => ({ symbol })));
  const [read, setRead] = useState<{ key: string; actions: ActionsBySymbol } | null>(null);

  useEffect(() => {
    if (!key) return;
    let live = true;
    const names = key.split(',');
    const batches = Array.from({ length: Math.ceil(names.length / BATCH) }, (_, i) => names.slice(i * BATCH, (i + 1) * BATCH).join(','));
    void Promise.all(batches.map((batch) => requestHoldingActions(batch))).then((answers) => {
      // A batch that failed leaves its names unanswered, which reads as unavailable.
      if (live) setRead({ key, actions: Object.assign({}, ...answers) as ActionsBySymbol });
    });
    return () => {
      live = false;
    };
  }, [key]);

  // Loading until this set of names has been answered; a name missing from an answer was not read.
  return useCallback((symbol: string) => (read?.key === key ? (read.actions[symbol] ?? null) : undefined), [read, key]);
}
