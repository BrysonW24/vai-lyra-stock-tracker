/**
 * Today - three lines about the reader's own book, plus report-only wording for the two blocks
 * under them. Nothing here is computed that the app does not already compute: values come from
 * bookTotals and the scan, thresholds from thresholdsForRisk. It reports and never says what to do.
 */
import type { CalendarEvent } from '@/lib/calendar';
import { formatCurrency, formatSignedPercent } from '@/lib/format';
import type { NextAction } from '@/lib/next-best-actions';
import { thresholdsForRisk, type PortfolioAction } from '@/lib/portfolio-actions';
import { bookTotals, isPriced, unpricedNote, type FxRates } from '@/lib/portfolio-totals';
import { currencyForSymbol } from '@/lib/symbols';
import type { PortfolioHolding, SignalRow, WatchlistRow } from '@/types/scanner';

export interface TodayLine {
  id: 'changed' | 'ahead' | 'overseas' | 'needs';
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
  events: CalendarEvent[];
  calendarSource: 'live' | 'sample';
  calendarUnavailable?: boolean;
  baseCurrency?: string;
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

const sydneyDate = (at: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney' }).format(at);
const shortDate = (isoDay: string) =>
  new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${isoDay}T00:00:00Z`));
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The newest bar behind the reader's names, or null when none of them are scored. */
function figuresAt(input: TodayInput): Date | null {
  const mine = new Set([...input.holdings.map((h) => h.symbol), ...input.watchedSymbols]);
  const times = input.signals
    .filter((s) => mine.has(s.symbol))
    .map((s) => Date.parse(s.lastUpdated))
    .filter(Number.isFinite);
  return times.length ? new Date(Math.max(...times)) : null;
}

function changedLine(input: TodayInput, at: Date | null): TodayLine {
  const base = { id: 'changed' as const, label: 'Your book', href: '/portfolio' };
  const { holdings } = input;
  if (holdings.length === 0) return { ...base, text: 'No holdings added yet.' };

  const book = bookTotals(holdings, input.baseCurrency ?? 'USD', input.cash ?? 0, input.fx ?? null);
  const bySymbol = new Map(input.signals.map((s) => [s.symbol, s]));
  const moves = holdings.flatMap((h) => {
    const signal = bySymbol.get(h.symbol);
    // A sample row's move is not this reader's day, outside the demo tour.
    if (!signal || (signal.sample && input.mode !== 'demo') || !Number.isFinite(signal.priceChange1d)) return [];
    return [{ symbol: h.symbol, pct: signal.priceChange1d }];
  });
  const largest = [...moves].sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct))[0];
  const up = moves.filter((m) => m.pct > 0).length;
  const down = moves.filter((m) => m.pct < 0).length;
  const worth = book.valued.length > 0 ? `${formatCurrency(book.value, book.currency)} in ${plural(book.valued.length, 'holding')}.` : '';
  const move = largest
    ? `${up} up, ${down} down. Largest move: ${largest.symbol} ${formatSignedPercent(largest.pct)}.`
    : 'No day change is available for these names.';
  const note = [at ? `Prices to ${shortDate(sydneyDate(at))}` : null, book.note].filter(Boolean).join('. ');
  return { ...base, text: [worth, move].filter(Boolean).join(' '), note: note || undefined };
}

function aheadLine(input: TodayInput): TodayLine {
  const base = { id: 'ahead' as const, label: 'Today and tonight', href: '/calendar' };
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
  if (due.length > 0) return { ...base, text: name(due[0]), more: due.slice(1, 3).map(name) };
  const next = relevant[0];
  return { ...base, text: next ? `Nothing scheduled. Next: ${name(next)}, ${shortDate(next.date)}.` : 'Nothing scheduled for your names.' };
}

/** Levels and limits that have been reached. */
export function reachedFacts(input: TodayInput): string[] {
  const t = thresholdsForRisk(input.riskComfort, input.maxPositionPct);
  const levels = input.watchlist
    .filter((w) => w.targetBuyZone != null && Number.isFinite(w.currentPrice) && w.currentPrice <= w.targetBuyZone)
    .map((w) => {
      const cur = currencyForSymbol(w.symbol);
      return `${w.symbol} is ${formatCurrency(w.currentPrice, cur)}, at or below the ${formatCurrency(w.targetBuyZone as number, cur)} level you set.`;
    });
  const holdings = input.holdings.flatMap((h) => {
    if (h.riskState === 'invalidated') return [`${h.symbol}: the setup Lyra scored has broken.`];
    if (h.unrealisedPnlPercent <= t.cutLossPct) {
      return [`${h.symbol} is ${formatSignedPercent(h.unrealisedPnlPercent)} against cost, past the ${t.cutLossPct}% loss line.`];
    }
    // The same risk read the block underneath shows, so the two never disagree.
    if (h.riskState === 'elevated_risk') return [`${h.symbol}: Lyra reads rising risk.`];
    if (h.portfolioWeight > t.maxPositionPct) {
      const whose = input.maxPositionPct ? 'your' : 'the default';
      return [`${h.symbol} is ${Math.round(h.portfolioWeight)}% of your holdings, above ${whose} ${t.maxPositionPct}% limit.`];
    }
    return [];
  });
  return [...levels, ...holdings];
}

function needsLine(input: TodayInput, at: Date | null): TodayLine {
  const base = { id: 'needs' as const, label: 'Needs you', href: '/portfolio' };
  if (input.holdings.length === 0 && input.watchedSymbols.length === 0) return { ...base, text: 'Nothing to check yet.', href: '/watchlist' };

  const stale = input.mode !== 'demo' && (!at || input.now.getTime() - at.getTime() > STALE_DAYS * 86_400_000);
  // Weights are unknown across two currencies, so the size limit was never checked.
  const mixed = new Set(input.holdings.filter(isPriced).map((h) => h.currency ?? 'USD')).size > 1;
  const gaps = [
    unpricedNote(input.holdings),
    mixed ? 'The size limit is not checked across two currencies' : null,
    stale ? (at ? `Prices stop at ${shortDate(sydneyDate(at))}, so this is not current` : 'No scored prices for your names') : null,
  ].filter(Boolean);
  const note = gaps.length ? gaps.join('. ') : undefined;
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
  return [changedLine(input, at), aheadLine(input), ...overseas, needsLine(input, at)];
}

/** The cockpit's rows, restated as facts: same order and thresholds, no instruction. */
export function reportPortfolioActions(
  actions: PortfolioAction[],
  holdings: PortfolioHolding[],
  riskComfort?: string | null,
  maxPositionPct?: number | null,
): PortfolioAction[] {
  const t = thresholdsForRisk(riskComfort, maxPositionPct);
  const bySymbol = new Map(holdings.map((h) => [h.symbol, h]));
  // "Nothing reached on your holdings" with no holdings would say a fourth time what the book line already says.
  return actions.filter((a) => !(a.kind === 'all_clear' && holdings.length === 0)).map((a) => {
    const h = a.symbol ? bySymbol.get(a.symbol) : undefined;
    const move = h ? `${formatSignedPercent(h.unrealisedPnlPercent)} against cost` : '';
    const say = (title: string, detail: string) => ({ ...a, title, detail });
    switch (a.kind) {
      case 'exit_invalidated':
        return say(`${a.symbol}: the setup has broken`, `${move}, score ${h?.signalScore}.`);
      case 'cut_loss':
        return say(`${a.symbol} is past the loss line`, `${move}. The line for this risk setting is ${t.cutLossPct}%.`);
      case 'reduce_risk':
        return say(`${a.symbol}: Lyra reads rising risk`, `${move}, score ${h?.signalScore}.`);
      case 'take_profit':
        return say(
          `${a.symbol} is ${move}`,
          h?.scanned === false ? `Lyra does not score ${a.symbol}.` : `At or past the ${t.takeProfitPct}% mark, or read as extended.`,
        );
      case 'trim_concentration':
        return say(`${a.symbol} is ${Math.round(h?.portfolioWeight ?? 0)}% of your holdings`, `Above the ${t.maxPositionPct}% single-name limit.`);
      case 'add_opportunity':
        return say(`${a.symbol} is setting up again`, `A name you hold. ${move}, score ${h?.signalScore}.`);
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
        return say(a.title.replace(/^Review (\S+) - /, '$1 is ') + ' against cost', 'Past the loss line, or Lyra reads rising risk.');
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
