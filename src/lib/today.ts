/**
 * Today - three lines about the reader's own book, plus report-only wording for the two blocks
 * under them. Nothing here is computed that the app does not already compute: values come from
 * bookTotals and the scan, thresholds from thresholdsForRisk. It reports and never says what to do.
 */
import type { CalendarEvent } from '@/lib/calendar';
import { dayMove } from '@/lib/day-move';
import { formatSharePrice, formatSignedPercent } from '@/lib/format';
import { localDayIso } from '@/lib/local-day';
import { lossMarkFrom, lossRead } from '@/lib/loss-mark';
import type { NextAction } from '@/lib/next-best-actions';
import { thresholdsForRisk, type PortfolioAction } from '@/lib/portfolio-actions';
import { oneNameLimit } from '@/lib/size-limit';
import { bookTotals, onePerName, rateInWords, shareRateDay, sharesOfAll, uniqueNames, unpricedNote, type FxRates } from '@/lib/portfolio-totals';
import { sessionDay } from '@/lib/saved-price-since';
import { tradeCurrency } from '@/lib/symbols';
import type { LocalQuotes } from '@/lib/local-dashboard';
import type { PortfolioHolding, SignalRow, WatchlistRow } from '@/types/scanner';
import { isKnown, NO_SCORE_YET } from '@/lib/score-words';

export interface TodayLine {
  id: 'market' | 'changed' | 'levels' | 'ahead' | 'overseas' | 'needs';
  label: string;
  text: string;
  /** Further facts, one per row. */
  more?: string[];
  /** Age of the figures, or what they leave out. */
  note?: string;
  href: string;
}

export interface TodayInput {
  mode: 'demo' | 'solo' | 'supabase';
  unavailable?: boolean;
  holdings: PortfolioHolding[];
  watchlist: WatchlistRow[];
  /** Every watched name, including those with no price level. */
  watchedSymbols: string[];
  signals: SignalRow[];
  quotes?: LocalQuotes;
  events: CalendarEvent[];
  calendarSource: 'live' | 'sample';
  calendarUnavailable?: boolean;
  baseCurrency?: string | null;
  cash?: number;
  fx?: FxRates | null;
  riskComfort?: string | null;
  maxPositionPct?: number | null;
  /** The overseas session in one sentence. No feed supplies it yet, so the line is not drawn. */
  overseas?: string | null;
  now: Date;
}

/** Figures older than this are not "today": covers a weekend plus one holiday. */
const STALE_DAYS = 4;

/** Said where the size of each holding could not be compared: two currencies and no exchange rate. */
export const TWO_CURRENCIES = 'Size not checked: two currencies';

const sydneyDate = (at: Date) => localDayIso(at);
const shortDate = (isoDay: string) =>
  new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${isoDay}T00:00:00Z`));
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The newest bar behind the reader's names, or null when none of them are scored. */
function figuresAt(input: TodayInput): Date | null {
  const times = [...input.holdings, ...input.watchlist]
    .map((row) => Date.parse(row.priceAsOf ?? ''))
    .filter(Number.isFinite);
  return times.length ? new Date(Math.max(...times)) : null;
}

function current(at: string | null | undefined, now: Date): boolean {
  const time = Date.parse(at ?? '');
  return Number.isFinite(time) && time <= now.getTime() && now.getTime() - time <= STALE_DAYS * 86_400_000;
}

function marketLine(input: TodayInput): TodayLine {
  const base = { id: 'market' as const, label: 'Market read', href: '/radar' };
  const read = input.signals.filter((s) => input.mode === 'demo' || !s.sample);
  if (!read.length) return { ...base, text: 'No market scan is available right now.' };
  const dated = read.map((s) => Date.parse(s.lastUpdated)).filter(Number.isFinite);
  const at = dated.length ? new Date(Math.max(...dated)) : null;
  return {
    ...base,
    text: `${input.mode === 'demo' ? 'Example scan' : 'Lyra scan'} covers ${plural(read.length, 'name')}${at ? `, latest read ${shortDate(sydneyDate(at))}` : ', with no dated read'}.`,
    note: 'Coverage of Lyra-scored names, not the whole market or a live exchange session.',
  };
}

function changedLine(input: TodayInput, at: Date | null): TodayLine {
  const base = { id: 'changed' as const, label: 'Your book', href: '/portfolio' };
  const holdings = onePerName(input.holdings);
  if (holdings.length === 0) return { ...base, text: 'No holdings added yet.' };

  const book = bookTotals(holdings, input.baseCurrency ?? null, input.cash ?? 0, input.fx ?? null);
  const bySymbol = new Map(input.signals.map((s) => [s.symbol, s]));
  const moves = holdings.flatMap((h) => {
    const signal = bySymbol.get(h.symbol);
    const quote = input.mode === 'solo' ? input.quotes?.[h.symbol] : undefined;
    const move = dayMove(h.symbol, {
      // A sample row's move is not this reader's day, outside the demo tour.
      signal: signal && current(signal.lastUpdated, input.now) ? (input.mode === 'demo' ? { ...signal, sample: false } : signal) : null,
      quote: current(quote?.asOf, input.now) ? quote : null,
      holding: current(h.priceAsOf, input.now) ? h : null,
    });
    // A name with no move is left out, never ranked at zero.
    return move ? [{ symbol: h.symbol, pct: move.pct }] : [];
  });
  const largest = [...moves].sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct))[0];
  const up = moves.filter((m) => m.pct > 0).length;
  const down = moves.filter((m) => m.pct < 0).length;
  // The same holding count as Home: a name left out of the total is said to be, never dropped from the count.
  const counted = book.valued.length < holdings.length ? `${book.valued.length} of ${plural(holdings.length, 'holding')}` : plural(holdings.length, 'holding');
  const worth = book.valued.length > 0 ? `${formatSharePrice(book.value, book.currency)} in ${counted}.` : '';
  const move = largest
    ? `${up} up, ${down} down. Largest move: ${largest.symbol} ${formatSignedPercent(largest.pct)}.`
    : 'No day change is available for these names.';
  const note = [at ? `Prices to ${shortDate(sydneyDate(at))}` : null, book.note].filter(Boolean).join('. ');
  return { ...base, text: [worth, move].filter(Boolean).join(' '), note: note || undefined };
}

function aheadLine(input: TodayInput): TodayLine {
  const base = { id: 'ahead' as const, label: 'Next dated event', href: '/calendar' };
  // The bundled sample calendar may only appear on the sample book.
  if (input.calendarSource === 'sample' && input.mode !== 'demo') return { ...base, text: 'This setup has no event calendar.' };
  if (input.calendarUnavailable) return { ...base, text: 'The calendar could not be read.' };

  const mine = new Set([...input.holdings.map((h) => h.symbol), ...input.watchedSymbols]);
  const today = sydneyDate(input.now);
  const relevant = input.events
    .filter((e) => (e.ticker ? mine.has(e.ticker) : e.type === 'macro' && e.importance === 'high'))
    .filter((e) => e.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date));
  const name = (e: CalendarEvent) => (e.ticker && !e.title.includes(e.ticker) ? `${e.ticker}: ${e.title}` : e.title);
  const due = relevant.filter((e) => e.date === today);
  if (due.length > 0) return { ...base, text: `${shortDate(today)}: ${name(due[0])}`, more: due.slice(1, 3).map((e) => `${shortDate(e.date)}: ${name(e)}`) };
  const next = relevant[0];
  return { ...base, text: next ? `Nothing scheduled. Next: ${name(next)}, ${shortDate(next.date)}.` : 'Nothing scheduled for your names.' };
}

function levelsLine(input: TodayInput): TodayLine {
  const base = { id: 'levels' as const, label: 'Your price levels', href: '/watchlist' };
  if (!input.watchlist.length) return { ...base, text: 'No saved price levels yet.' };
  const checked = input.watchlist
    .filter((w) => !w.levelUnchecked && w.targetBuyZone != null && w.targetBuyZone > 0 && Number.isFinite(w.currentPrice) && current(w.priceAsOf, input.now))
    .map((w) => ({ row: w, gap: ((w.currentPrice - (w.targetBuyZone as number)) / (w.targetBuyZone as number)) * 100 }))
    .sort((a, b) => Math.abs(a.gap) - Math.abs(b.gap));
  const closest = checked[0];
  if (!closest) return { ...base, text: 'No dated, split-checked price level can be compared.' };
  const { row, gap } = closest;
  const day = row.priceBarDay ?? row.priceSessionDate ?? sydneyDate(new Date(row.priceAsOf as string));
  return {
    ...base,
    text: `${row.symbol} is ${Math.abs(gap).toFixed(1)}% ${gap > 0 ? 'above' : gap < 0 ? 'below' : 'at'} your ${formatSharePrice(row.targetBuyZone as number, tradeCurrency(row.symbol))} level.`,
    note: `Price session ${shortDate(day)}. Closest of ${plural(checked.length, 'comparable level')}.`,
  };
}

/** False while a holding's split history is still being read, could not be read, or leaves its share count unclear. */
function figuresSettled(h: PortfolioHolding): boolean {
  return !h.splitCheck && !h.splitUnclear;
}

const names = (rows: PortfolioHolding[]) => uniqueNames(rows).join(', ');

/** One level or limit that has been reached, with the name it is about. */
export interface ReachedItem {
  symbol: string;
  text: string;
}

/** The same fact with its figures, for a screen that writes its own row (lib/next-rows). */
export interface ReachedFact extends ReachedItem {
  kind: 'level' | 'broken' | 'loss' | 'risk' | 'size';
  /** Where it stands: the price, the change against cost in percent, or the share of the holdings in percent. */
  value: number;
  /** The line it reached: the saved level, the loss line or the size limit. Null for the two that have no line. */
  line: number | null;
  /** The day of the price it was read from (YYYY-MM-DD). Null when no dated price is behind it. */
  day: string | null;
}

/** The day a row's price is from, as the exchange's own session where that is known. */
export const priceDay = (row: { symbol: string; priceBarDay?: string | null; priceSessionDate?: string; priceAsOf?: string | null }): string | null =>
  row.priceBarDay ?? row.priceSessionDate ?? sessionDay(row.priceAsOf, row.symbol);

/** Every level and limit that has been reached. A name can be here more than once, the first being the one to say. */
export function everyReached(input: TodayInput): ReachedFact[] {
  const t = thresholdsForRisk(input.riskComfort, input.maxPositionPct);
  const levels = input.watchlist
    .filter((w) => !w.levelUnchecked && w.targetBuyZone != null && current(w.priceAsOf, input.now) && Number.isFinite(w.currentPrice) && w.currentPrice <= w.targetBuyZone)
    .map((w): ReachedFact => {
      const cur = tradeCurrency(w.symbol);
      const level = w.targetBuyZone as number;
      return { symbol: w.symbol, kind: 'level', value: w.currentPrice, line: level, day: priceDay(w), text: `${w.symbol} is ${formatSharePrice(w.currentPrice, cur)}, at or below the ${formatSharePrice(level, cur)} level you set.` };
    });
  // A size limit compares each holding with the whole book, so it is only stated once every holding's
  // share count and price have settled: one still being checked or left out for a split moves them all.
  const rateFrom = shareRateDay(input.holdings, input.fx);
  const bookSettled = input.holdings.every(figuresSettled);
  const holdings = onePerName(sharesOfAll(input.holdings, input.fx ?? null) ?? input.holdings).flatMap((h): ReachedFact[] => {
    const base = { symbol: h.symbol, day: priceDay(h) };
    const facts: ReachedFact[] = [];
    if (h.riskState === 'invalidated') facts.push({ ...base, kind: 'broken', value: Number.NaN, line: null, text: `${h.symbol}: the setup Lyra scored has broken.` });
    const loss = lossRead(h, input.riskComfort);
    if (loss?.past) {
      facts.push({ ...base, kind: 'loss', value: loss.pct, line: loss.mark, text: `${h.symbol} is ${formatSignedPercent(loss.pct)} against cost, past the ${loss.mark}% loss line.` });
    }
    // The same risk read the block underneath shows, so the two never disagree.
    if (h.riskState === 'elevated_risk') facts.push({ ...base, kind: 'risk', value: Number.NaN, line: null, text: `${h.symbol}: Lyra reads rising risk.` });
    if (bookSettled && h.portfolioWeight > t.maxPositionPct) {
      const whose = oneNameLimit(input.maxPositionPct).own ? 'your' : 'the default';
      facts.push({ ...base, kind: 'size', value: h.portfolioWeight, line: t.maxPositionPct, text: `${h.symbol} is ${Math.round(h.portfolioWeight)}% of your holdings, above ${whose} ${t.maxPositionPct}% limit${rateFrom ? `, at ${rateInWords(rateFrom)}` : ''}.` });
    }
    return facts;
  });
  return [...levels, ...holdings];
}

/** Levels and limits that have been reached: each level, then the first fact for each holding. */
export function reachedItems(input: TodayInput): ReachedItem[] {
  const said = new Set<string>();
  return everyReached(input)
    .filter((fact) => fact.kind === 'level' || (!said.has(fact.symbol) && said.add(fact.symbol)))
    .map(({ symbol, text }) => ({ symbol, text }));
}

/** Levels and limits that have been reached. */
export function reachedFacts(input: TodayInput): string[] {
  return reachedItems(input).map((item) => item.text);
}

/** What the figures leave out, each said once, in the same words on every page that shows these facts. */
function needsGaps(input: TodayInput, at: Date | null): string[] {
  const stale = input.mode !== 'demo' && [...input.holdings, ...input.watchlist].some((row) => !current(row.priceAsOf, input.now));
  const checking = input.holdings.filter((h) => h.splitCheck === 'pending');
  const unread = input.holdings.filter((h) => h.splitCheck === 'failed');
  const unclear = input.holdings.filter((h) => h.splitUnclear);
  return [
    checking.length ? `Still checking the split history for ${names(checking)}` : null,
    unread.length ? `The size limit and loss line left out ${names(unread)}: its split history could not be read` : null,
    // The reason (share count unclear after a split) is said once, on Your book; here only what it cost this card.
    unclear.length ? `The size limit and loss line left out ${names(unclear)}` : null,
    unpricedNote(input.holdings.filter((h) => !h.splitUnclear)),
    sharesOfAll(input.holdings, input.fx ?? null) ? null : TWO_CURRENCIES,
    stale ? (at ? `Some prices are missing or older than ${shortDate(sydneyDate(new Date(input.now.getTime() - STALE_DAYS * 86_400_000)))}` : 'No dated prices for your names') : null,
    input.watchlist.some((row) => row.levelUnchecked) ? 'Some saved levels could not be checked against share splits' : null,
  ].filter((gap): gap is string => Boolean(gap));
}

/**
 * Home's "Needs you" card: the facts /today lists first, from the same function, plus the closest saved level
 * and what the figures leave out. `empty` is true when the reader has no names at all.
 */
export function buildNeedsYou(input: TodayInput): { items: ReachedItem[]; closestLevel: string | null; note?: string; gaps: string[]; empty: boolean; checking: boolean } {
  const empty = input.holdings.length === 0 && input.watchedSymbols.length === 0;
  if (empty || input.unavailable) return { items: [], closestLevel: null, gaps: [], empty, checking: false };
  const closest = levelsLine(input);
  const comparable = input.watchlist.length > 0 && closest.note !== undefined;
  const gaps = needsGaps(input, figuresAt(input));
  return { items: reachedItems(input), closestLevel: comparable ? closest.text : null, note: gaps.join('. ') || undefined, gaps, empty, checking: input.holdings.some((h) => h.splitCheck === 'pending') };
}

function needsLine(input: TodayInput, at: Date | null): TodayLine {
  const base = { id: 'needs' as const, label: 'Needs you', href: '/portfolio' };
  if (input.holdings.length === 0 && input.watchedSymbols.length === 0) return { ...base, text: 'Nothing to check yet.', href: '/watchlist' };

  const note = needsGaps(input, at).join('. ') || undefined;
  const facts = reachedFacts(input);
  if (facts.length === 0) {
    // "Nothing" is only claimed when every figure behind it is there and current.
    return { ...base, text: note ? 'Nothing reached in the figures Lyra has.' : 'Nothing needs you today.', note };
  }
  const rest = facts.length - 3;
  return { ...base, text: facts[0], more: [...facts.slice(1, 3), ...(rest > 0 ? [`And ${rest} more.`] : [])], note };
}

export function buildTodayLines(input: TodayInput): TodayLine[] {
  if (input.unavailable) {
    return [{ id: 'changed', label: 'Your book', text: 'Your data could not be read just now.', href: '/portfolio' }];
  }
  const at = figuresAt(input);
  const overseas: TodayLine[] = input.overseas ? [{ id: 'overseas', label: 'Overseas', text: input.overseas, href: '/economy' }] : [];
  return [marketLine(input), changedLine(input, at), levelsLine(input), aheadLine(input), ...overseas, needsLine(input, at)];
}

/** The cockpit's rows, restated as facts: same order and thresholds, no instruction. */
export function reportPortfolioActions(
  actions: PortfolioAction[],
  holdings: PortfolioHolding[],
  riskComfort?: string | null,
  maxPositionPct?: number | null,
): PortfolioAction[] {
  const t = thresholdsForRisk(riskComfort, maxPositionPct);
  const bySymbol = new Map(onePerName(holdings).map((h) => [h.symbol, h]));
  // "Nothing reached on your holdings" with no holdings would say a fourth time what the book line already says.
  return actions.filter((a) => !(a.kind === 'all_clear' && holdings.length === 0)).map((a) => {
    const h = a.symbol ? bySymbol.get(a.symbol) : undefined;
    const move = h ? `${formatSignedPercent(h.unrealisedPnlPercent)} against cost` : '';
    const say = (title: string, detail: string) => ({ ...a, title, detail });
    // "score 72", or "no score yet" - never "score null".
    const score = h && isKnown(h.signalScore) ? `score ${h.signalScore}` : NO_SCORE_YET;
    switch (a.kind) {
      case 'exit_invalidated':
        return say(`${a.symbol}: the setup has broken`, `${move}, ${score}.`);
      case 'cut_loss':
        return say(`${a.symbol} is past the loss line`, `${formatSignedPercent((h && lossRead(h, riskComfort)?.pct) ?? Number.NaN)} against cost, past the ${t.cutLossPct}% line ${lossMarkFrom(riskComfort)}.`);
      case 'reduce_risk':
        return say(`${a.symbol}: Lyra reads rising risk`, `${move}, ${score}.`);
      case 'take_profit':
        return say(
          `${a.symbol} is ${move}`,
          h?.scanned === false ? `Lyra does not score ${a.symbol}.` : `At or past the ${t.takeProfitPct}% mark, or read as extended.`,
        );
      case 'trim_concentration':
        return say(`${a.symbol} is ${Math.round(h?.portfolioWeight ?? 0)}% of your holdings`, `Above the ${t.maxPositionPct}% single-name limit.`);
      case 'add_opportunity':
        return say(`${a.symbol} is setting up again`, `A name you hold. ${move}, ${score}.`);
      case 'deploy_cash':
        return say(a.title, 'Cash you entered, as a share of your account.');
      case 'goal_behind':
        return say(a.title, 'On your monthly top-up alone, the target is more than three years away.');
      case 'all_clear':
        return say(
          'Nothing reached on your holdings',
          holdings.length ? 'No loss line, size limit or risk read has been reached.' : 'No open positions yet.',
        );
    }
  });
}

export function reportNextActions(actions: NextAction[]): NextAction[] {
  return actions.flatMap((a) => {
    const say = (title: string, detail: string) => [{ ...a, title, detail }];
    switch (a.kind) {
      case 'paper_test':
        return []; // a suggestion with no fact behind it
      case 'review_position':
        return say(a.title.replace(/^Review (\S+) - /, '$1 is ') + ' against cost', a.detail);
      case 'watch_setup':
        return say(a.title, 'Not on your watchlist or in your holdings.');
      case 'approaching_target':
        return say(a.title.replace('its target buy zone', 'the level you set'), 'From your watchlist.');
      case 'add_watchlist':
        // A bare "Add NVDA" button reads like a purchase, so this one only opens the watchlist.
        return [{ ...a, title: 'Your watchlist is empty', detail: 'Names you watch appear here.', cta: { label: 'Watchlist', href: '/watchlist' } }];
      case 'add_portfolio':
        return []; // "No holdings added yet" is already said once, in the book line; a second card repeats it
      default:
        return [a];
    }
  });
}
