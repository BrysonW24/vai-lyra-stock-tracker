'use client';

/**
 * Solo keeps the book in the browser and scans only a handful of names, so anything else the user
 * holds or watches is priced here through the public lookup route - price only, no signal.
 */
import { requestTickerLookup } from '@/lib/request-quote';
import { useEffect, useState } from 'react';
import { holdingSplit } from '@/lib/holding-splits';
import type { LocalQuotes } from '@/lib/local-dashboard';
import { loadLocalHoldings, PORTFOLIO_CHANGED_EVENT } from '@/lib/local-portfolio';
import { loadLocalWatchlist, WATCHLIST_CHANGED_EVENT } from '@/lib/local-watchlist';
import { holdingsKey, requestHoldingActions } from '@/lib/request-holding-actions';
import { beginPriceRead } from '@/lib/solo-prices-reading';
import type { SignalRow } from '@/types/scanner';
import { sessionDay } from '@/lib/saved-price-since';

type Quote = LocalQuotes[string];

/** The lookup route allows 30 a minute per address. */
const MAX_QUOTES = 30;
const TTL_MS = 60_000;
const cache = new Map<string, { at: number; quote: Promise<Quote | null> }>();

async function requestQuote(symbol: string): Promise<Quote | null> {
  try {
    const response = await requestTickerLookup(symbol);
<<<<<<< HEAD
    const body = (await response.json()) as { valid?: boolean; retired?: boolean; price?: number | null; currency?: string | null; asOf?: string | null };
    if (body.retired) return { currency: null, retired: true };
    return body.valid && typeof body.price === 'number' ? { price: body.price, currency: body.currency ?? null, asOf: body.asOf ?? null } : null;
=======
    const body = (await response.json()) as { valid?: boolean; retired?: boolean; price?: number | null; currency?: string | null; changePercent?: number | null };
    if (body.retired) return { currency: null, retired: true };
    return body.valid && typeof body.price === 'number' ? { price: body.price, currency: body.currency ?? null, changePercent: body.changePercent ?? null } : null;
>>>>>>> origin/main
  } catch {
    return null;
  }
}

/** Shared across the panels on a page; a miss is not kept, so a transient failure is retried. */
function quoteFor(symbol: string): Promise<Quote | null> {
  const hit = cache.get(symbol);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.quote;
  const quote = requestQuote(symbol).then((result) => {
    if (!result) cache.delete(symbol);
    return result;
  });
  cache.set(symbol, { at: Date.now(), quote });
  return quote;
}

const NONE: LocalQuotes = {};

export function useSoloQuotes(signals: SignalRow[], enabled = true): LocalQuotes {
  const [quotes, setQuotes] = useState<LocalQuotes>(NONE);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const load = async () => {
      const done = beginPriceRead();
      try {
        await read();
      } finally {
        done();
      }
    };
    const read = async () => {
      const scanned = new Set(signals.filter((signal) => signal.close > 0).map((signal) => signal.symbol));
      const mine = [...loadLocalHoldings(), ...loadLocalWatchlist()].map((item) => item.symbol);
      const wanted = [...new Set(mine)].filter((symbol) => !scanned.has(symbol)).slice(0, MAX_QUOTES);
      const found = await Promise.all(wanted.map(async (symbol) => [symbol, await quoteFor(symbol)] as const));
      const next: LocalQuotes = Object.fromEntries(found.filter((entry): entry is readonly [string, Quote] => entry[1] !== null));
      const held = loadLocalHoldings();
      const actions = held.length ? await requestHoldingActions(holdingsKey(held)) : null;
      // A split takes effect on its EXCHANGE's session day (New York, Sydney for .AX), never the reader's day.
      const nowStamp = new Date().toISOString();
      for (const holding of held) {
        const known = actions?.[holding.symbol];
        const entry = next[holding.symbol] ?? { currency: known?.currency ?? null };
        next[holding.symbol] = { ...entry, splitsRead: known ? 'ok' : 'failed' };
        if (!known) continue;
        const price = signals.find((signal) => signal.symbol === holding.symbol)?.close ?? next[holding.symbol]?.price;
        const split = holdingSplit({ purchaseDate: holding.purchaseDate, averagePrice: holding.averageBuyPrice }, known, sessionDay(nowStamp, holding.symbol) ?? nowStamp.slice(0, 10), price);
        if (split && split.state !== 'after') next[holding.symbol] = { ...next[holding.symbol]!, split };
      }
      if (live && Object.keys(next).length > 0) setQuotes(next);
    };
    void load();
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, load);
    window.addEventListener(WATCHLIST_CHANGED_EVENT, load);
    return () => {
      live = false;
      window.removeEventListener(PORTFOLIO_CHANGED_EVENT, load);
      window.removeEventListener(WATCHLIST_CHANGED_EVENT, load);
    };
  }, [signals, enabled]);

  return quotes;
}
