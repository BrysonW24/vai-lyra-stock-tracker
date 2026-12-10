'use client';

import { useEffect, useMemo, useState } from 'react';
import { searchUniverse, type UniverseTicker } from '@/lib/universe';

/**
 * Type-ahead suggestions: the bundled starter list at once, then the weekly reference list merged in
 * when it answers (a short pause after the last key). A failed or slow lookup leaves the starter list.
 */
export function useUniverseSearch(query: string, limit = 7): UniverseTicker[] {
  const starter = useMemo(() => searchUniverse(query, limit), [query, limit]);
  const [fetched, setFetched] = useState<{ query: string; stocks: UniverseTicker[] }>({ query: '', stocks: [] });

  useEffect(() => {
    const q = query.trim();
    if (!q) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/reference/stocks?q=${encodeURIComponent(q)}`, { signal: controller.signal })
        .then((res) => (res.ok ? res.json() : null))
        .then((body: { stocks?: UniverseTicker[] } | null) => {
          if (body?.stocks) setFetched({ query, stocks: body.stocks });
        })
        .catch(() => undefined);
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  return useMemo(() => {
    if (fetched.query !== query || fetched.stocks.length === 0) return starter;
    const seen = new Set<string>();
    return [...fetched.stocks, ...starter].filter((t) => (seen.has(t.symbol) ? false : (seen.add(t.symbol), true))).slice(0, limit);
  }, [fetched, query, starter, limit]);
}
