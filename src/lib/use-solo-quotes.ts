'use client';

/**
 * Solo keeps the book in the browser and scans only a handful of names, so anything else the user
 * holds or watches is priced here through the public lookup route - price only, no signal.
 */
import { rangeFor, type ClosesBySymbol } from '@/lib/portfolio-lines';
import { requestHoldingCloses } from '@/lib/request-holding-closes';
import { requestTickerLookup } from '@/lib/request-quote';
import { useEffect, useState } from 'react';
import { holdingSplit, knownSplits, type HoldingSplit, type SplitActions } from '@/lib/holding-splits';
import { buildLocalPortfolioHoldings, type LocalQuotes } from '@/lib/local-dashboard';
import { loadLocalHoldings, PORTFOLIO_CHANGED_EVENT, type LocalHolding } from '@/lib/local-portfolio';
import { loadLocalWatchlist, WATCHLIST_CHANGED_EVENT } from '@/lib/local-watchlist';
import { holdingsKey, requestHoldingActions } from '@/lib/request-holding-actions';
import { beginPriceRead } from '@/lib/solo-prices-reading';
import type { PortfolioHolding, SignalRow } from '@/types/scanner';
import { sessionDay } from '@/lib/saved-price-since';
import { tradeCurrency } from '@/lib/symbols';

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

/** The split a holding's record does not count yet, or null. A split takes effect on its exchange's session day. */
function missingSplit(holding: LocalHolding, known: SplitActions, price: number | undefined, nowStamp: string): HoldingSplit | null {
  const split = holdingSplit({ purchaseDate: holding.purchaseDate, averagePrice: holding.averageBuyPrice, countedOn: holding.countedOn }, known, sessionDay(nowStamp, holding.symbol) ?? nowStamp.slice(0, 10), price);
  return split && split.state !== 'after' ? split : null;
}

/** Prices and splits for a book, with the names watched beside it. The book is read again after the prices, as it may have changed. */
async function quotesOf(book: () => LocalHolding[], watched: string[], signals: SignalRow[]): Promise<LocalQuotes> {
  const scanned = new Map(signals.filter((signal) => signal.close > 0 && !signal.sample).map((signal) => [signal.symbol, signal.close]));
  const mine = [...book().map((item) => item.symbol), ...watched];
  const wanted = [...new Set(mine)].filter((symbol) => !scanned.has(symbol)).slice(0, MAX_QUOTES);
  const found = await Promise.all(wanted.map(async (symbol) => [symbol, await quoteFor(symbol)] as const));
  const next: LocalQuotes = Object.fromEntries(found.filter((entry): entry is readonly [string, Quote] => entry[1] !== null));
  const held = book();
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
    const split = missingSplit(holding, known, price, nowStamp);
    if (split) next[holding.symbol] = { ...next[holding.symbol]!, split };
  }
  return next;
}

/** The last daily close as a price, with the day it is from and the day's move. Null with nothing to go on. */
function lastClose(series: ClosesBySymbol[string], symbol: string): Quote | null {
  const price = series?.closes.at(-1);
  const before = series?.closes.at(-2);
  if (!series || !price || !(price > 0)) return null;
  return { price, currency: tradeCurrency(symbol), changePercent: before && before > 0 ? (price / before - 1) * 100 : null, asOf: null, sessionDate: series.dates.at(-1) };
}

/**
 * The lookup allows thirty names a minute, and a broker file can bring more. A name it was not asked about, or gave no
 * answer for, is priced at its last daily close: the closes its line is drawn from, which come thirty names a request.
 */
async function closesFor(lots: LocalHolding[], looked: LocalQuotes): Promise<LocalQuotes> {
  const symbols = [...new Set(lots.map(({ symbol }) => symbol))];
  const missing = symbols.filter((symbol, index) => typeof looked[symbol]?.price !== 'number' && !looked[symbol]?.retired && (index >= MAX_QUOTES || unread.has(symbol)));
  if (!missing.length) return NONE;
  const closes = await requestHoldingCloses(holdingsKey(lots), rangeFor('Bought'));
  return Object.fromEntries(missing.flatMap((symbol) => {
    const quote = lastClose(closes?.[symbol], symbol);
    return quote ? [[symbol, { ...quote, splitsRead: looked[symbol]?.splitsRead }] as const] : [];
  }));
}

/**
 * Holdings that are not this device's saved book, such as the ones setup has just read, priced as that book is. A share
 * bought on several days comes as several lots, and a split can fall between two of them, so each lot has its own.
 */
export async function readHoldings(lots: LocalHolding[]): Promise<{ rows: PortfolioHolding[]; quotes: LocalQuotes }> {
  if (!lots.length) return { rows: [], quotes: NONE };
  const looked = await quotesOf(() => lots, [], []);
  const quotes: LocalQuotes = { ...looked, ...(await closesFor(lots, looked)) };
  const actions = await requestHoldingActions(holdingsKey(lots));
  const nowStamp = new Date().toISOString();
  const rows = lots.flatMap((lot) => {
    const { split: _shared, ...quote } = quotes[lot.symbol] ?? { currency: null };
    const known = knownSplits(actions?.[lot.symbol]);
    const split = known ? missingSplit(lot, known, quote.price, nowStamp) : null;
    return buildLocalPortfolioHoldings([lot], [], { [lot.symbol]: { ...quote, ...(split ? { split } : {}) } }, { awaitSplits: true });
  });
  return { rows, quotes };
}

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
      const next = await quotesOf(loadLocalHoldings, loadLocalWatchlist().map((item) => item.symbol), signals);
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
