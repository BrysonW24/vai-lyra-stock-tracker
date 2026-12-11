'use client';

import { useEffect, useMemo, useState } from 'react';
import { searchUniverse, type UniverseTicker } from '@/lib/universe';
import { isSupabaseConfigured } from '@/lib/supabase/client';

/** Share one in-flight read between the type-ahead ranking and its active-scan dot. A later mount
 * gets a fresh switch read, so a name disabled while the app stays open is not pinned forever. */
export interface ScanNameSets { symbols?: string[] | null; activeSymbols?: string[] | null }
let pendingNames: Promise<ScanNameSets | null> | null = null;
export function requestScanNameSets(): Promise<ScanNameSets | null> {
  pendingNames ??= fetch('/api/names-scored')
    .then((res) => (res.ok ? res.json() : null))
    .catch(() => null)
    .finally(() => { pendingNames = null; });
  return pendingNames;
}

/** Scored names first, unscored after; keeps each group's own order. */
export function leadWithScored<T extends { scored?: boolean }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => Number(b.scored === true) - Number(a.scored === true));
}

/**
 * Type-ahead suggestions: the bundled starter list at once, then the weekly reference list merged in
 * when it answers (a short pause after the last key). A failed or slow lookup leaves the starter list.
 */
export function useUniverseSearch(query: string, limit = 7): UniverseTicker[] {
  const [scored, setScored] = useState<Set<string> | null>(null);
  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    let live = true;
    requestScanNameSets().then((body) => {
      if (live && body?.symbols) setScored(new Set(body.symbols.map((symbol) => symbol.toUpperCase())));
    });
    return () => {
      live = false;
    };
  }, []);
  const merged = useMerged(query, limit);
  // scored is true or false only when a live scan could say; otherwise it is left unknown and nothing is claimed.
  // Names Lyra scores lead; the ones it only prices follow (the sort is stable, so the order within each is kept).
  return useMemo(() => (scored ? leadWithScored(merged.map((t) => ({ ...t, scored: scored.has(t.symbol.toUpperCase()) }))) : merged), [merged, scored]);
}

function useMerged(query: string, limit: number): UniverseTicker[] {
  const starter = useMemo(() => {
    const typed = query.trim();
    const asxOnly = /^(ASX:)|\.(AX|ASX)$/i.test(typed);
    const clean = typed.replace(/^ASX:/i, '').replace(/\.ASX$/i, '.AX');
    return searchUniverse(clean, limit).filter((row) => !asxOnly || row.symbol.endsWith('.AX'));
  }, [query, limit]);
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
