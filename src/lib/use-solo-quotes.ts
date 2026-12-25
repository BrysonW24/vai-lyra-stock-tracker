'use client';

/**
 * Solo keeps the book in the browser and scans only a handful of names, so anything else the user
 * holds or watches is priced here through the public lookup route - price only, no signal.
 */
import { requestTickerLookup } from '@/lib/request-quote';
import { useEffect, useState } from 'react';
import { holdingSplit, knownSplits } from '@/lib/holding-splits';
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

/** Names whose last lookup gave no answer: it failed or was told to wait. A name with no listing is not one. */
const unread = new Set<string>();
/**
 * Names the route answered for with no price, without saying the source has nothing under them. That is its
 * answer when the price source did not answer, and also for a name the source knows but has no dated price
 * for. The two cannot be told apart from one answer, so `read` decides from the whole read.
 */
const silent = new Set<string>();
const READ_AGAIN_EVENT = 'lyra:prices-read-again';

/** "Try again": every screen showing this device's own book reads its prices once more. */
export function readPricesAgain() {
  window.dispatchEvent(new Event(READ_AGAIN_EVENT));
}

async function requestQuote(symbol: string): Promise<Quote | null> {
  try {
    const response = await requestTickerLookup(symbol);
    // Only a reply that says it failed (429 when told to wait, or a server error) is no answer.
    if (response.ok === false) {
      unread.add(symbol);
      silent.delete(symbol);
      return null;
    }
    unread.delete(symbol);
    silent.delete(symbol);
    const body = (await response.json()) as { valid?: boolean; notFound?: boolean; retired?: boolean; price?: number | null; currency?: string | null; changePercent?: number | null; asOf?: string | null; sessionDate?: string; source?: string };
    if (body.retired) return { currency: null, retired: true };
    const quote: Quote | null = body.valid && typeof body.price === 'number' ? { price: body.price, currency: body.currency ?? null, changePercent: body.changePercent ?? null, asOf: body.asOf ?? null, ...(body.sessionDate ? { sessionDate: body.sessionDate, source: body.source } : {}) } : null;
    // `notFound` is the route's word for "the source has nothing under this symbol": a name with no listing.
    if (!quote && !body.notFound) silent.add(symbol);
    return quote;
  } catch {
    unread.add(symbol);
    silent.delete(symbol);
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
      const scanned = new Map(signals.filter((signal) => signal.close > 0 && !signal.sample).map((signal) => [signal.symbol, signal.close]));
      const mine = [...loadLocalHoldings(), ...loadLocalWatchlist()].map((item) => item.symbol);
      const wanted = [...new Set(mine)].filter((symbol) => !scanned.has(symbol)).slice(0, MAX_QUOTES);
      const found = await Promise.all(wanted.map(async (symbol) => [symbol, await quoteFor(symbol)] as const));
      const next: LocalQuotes = Object.fromEntries(found.filter((entry): entry is readonly [string, Quote] => entry[1] !== null));
      const held = loadLocalHoldings();
      // No answer is kept apart from "no listing", so a screen can say the read failed and offer to try again.
      // A lookup that failed or was told to wait is no answer. One that came back with no price and no word on
      // the listing is no answer only when nothing else the reader holds has a price, looked up here or from the
      // scan: then there is nothing to draw. Otherwise it is left out of the total and named, as before, so that
      // one name the source has no dated price for cannot keep the total off the page for good.
      // Only holdings are marked: a watched name that could not be read keeps the price already on screen.
      const somePriced = found.some(([, quote]) => typeof quote?.price === 'number') || held.some((holding) => scanned.has(holding.symbol));
      const holds = new Set(held.map((holding) => holding.symbol));
      for (const [symbol, quote] of found) {
        if (quote !== null || !holds.has(symbol)) continue;
        if (unread.has(symbol) || (silent.has(symbol) && !somePriced)) next[symbol] = { currency: null, unread: true };
      }
      const actions = held.length ? await requestHoldingActions(holdingsKey(held)) : null;
      // A split takes effect on its EXCHANGE's session day (New York, Sydney for .AX), never the reader's day.
      const nowStamp = new Date().toISOString();
      for (const holding of held) {
        const known = knownSplits(actions?.[holding.symbol]);
        // A price that could not be read still has the currency the splits read gave.
        const read = next[holding.symbol];
        const entry = read && !read.unread ? read : { ...read, currency: actions?.[holding.symbol]?.currency ?? null };
        next[holding.symbol] = { ...entry, splitsRead: known ? 'ok' : 'failed' };
        if (!known) continue;
        const price = scanned.get(holding.symbol) ?? entry.price;
        const split = holdingSplit({ purchaseDate: holding.purchaseDate, averagePrice: holding.averageBuyPrice, countedOn: holding.countedOn }, known, sessionDay(nowStamp, holding.symbol) ?? nowStamp.slice(0, 10), price);
        if (split && split.state !== 'after') next[holding.symbol] = { ...next[holding.symbol]!, split };
      }
      if (live && Object.keys(next).length > 0) setQuotes(next);
    };
    void load();
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, load);
    window.addEventListener(WATCHLIST_CHANGED_EVENT, load);
    window.addEventListener(READ_AGAIN_EVENT, load);
    return () => {
      live = false;
      window.removeEventListener(READ_AGAIN_EVENT, load);
      window.removeEventListener(PORTFOLIO_CHANGED_EVENT, load);
      window.removeEventListener(WATCHLIST_CHANGED_EVENT, load);
    };
  }, [signals, enabled]);

  return quotes;
}
