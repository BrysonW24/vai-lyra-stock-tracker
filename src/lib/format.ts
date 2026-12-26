// The function's own file: 'date-fns' itself loads 304 files, and almost half the test files reach this one.
import { formatDistanceToNowStrict } from 'date-fns/formatDistanceToNowStrict';
import type { SignalStatus } from '@/types/scanner';
import { tradeCurrency } from '@/lib/symbols';

const toPlaces = (value: number, digits: number): string =>
  value.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits });

/** Whether a figure prints as nothing at this many places, so its sign and colour can agree with what is printed. */
export function roundsToNothing(value: number, digits = 1): boolean {
  return Number.isFinite(value) && !/[1-9]/.test(toPlaces(value, digits));
}

export function formatNumber(value: number, digits = 1): string {
  // Non-finite input reads as MISSING, never as a plausible zero - '0.0' masked upstream
  // data errors as real readings (RSI 0.0 looks like extreme oversold; 2026-08-11 audit).
  if (!Number.isFinite(value)) {
    return '-';
  }

  // A small fall that rounds to nothing is "0.0", never "-0.0": there is no such figure.
  return toPlaces(roundsToNothing(value, digits) ? 0 : value, digits);
}

/** Show fractional shares to four places across the book and trade log. */
export function formatShares(value: number): string {
  if (!Number.isFinite(value)) return '-';
  return value.toLocaleString('en-US', { maximumFractionDigits: 4 });
}

export function formatPercent(value: number, digits = 1): string {
  // '-' not '-%': unmeasured reads as missing, never as a unit with no number.
  if (!Number.isFinite(value)) return '-';
  return `${formatNumber(value, digits)}%`;
}

export function formatSignedNumber(value: number, digits = 1): string {
  // Unmeasured reads as missing, not as a signed zero-ish artefact ("+-" / "--").
  if (!Number.isFinite(value)) return '-';
  const formatted = formatNumber(Math.abs(value), digits);
  if (value >= 0) return `+${formatted}`;
  // As in formatNumber: a fall that rounds to nothing carries no minus.
  return roundsToNothing(value, digits) ? formatted : `-${formatted}`;
}

export function formatSignedPercent(value: number, digits = 1): string {
  if (!Number.isFinite(value)) return '-';
  return `${formatSignedNumber(value, digits)}%`;
}

export function formatCurrency(value: number, currency = 'USD'): string {
  if (!Number.isFinite(value)) {
    return '-';
  }
  // A code Lyra could not tell ('unknown') is never made a dollar: it is a plain number.
  if (!/^[A-Z]{3}$/.test(currency)) {
    return value.toLocaleString('en-US', { maximumFractionDigits: 2 });
  }

  return value.toLocaleString('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  });
}

/** The currency as a reader writes it: A$, NZ$, US$, £. */
export const currencySign = (currency: string): string => (currency === 'USD' ? 'US$' : formatCurrency(0, currency).replace(/[\d.,\s]/g, ''));

/**
 * Book money in whole dollars, with no country on a US figure ("$10,078"). Beside other money use formatWholeMoney.
 * A price per share keeps its cents through formatCurrency. Under half a dollar reads as $0, never -$0.
 */
export function formatWholeCurrency(value: number, currency = 'USD'): string {
  if (!Number.isFinite(value)) return '-';
  const whole = Math.round(value);
  // A code Lyra could not tell ('unknown') is a plain whole number, never dollars and never a thrown error.
  if (!/^[A-Z]{3}$/.test(currency)) return (whole === 0 ? 0 : whole).toLocaleString('en-US', { maximumFractionDigits: 0 });
  return (whole === 0 ? 0 : whole).toLocaleString('en-US', { style: 'currency', currency, minimumFractionDigits: 0, maximumFractionDigits: 0 });
}

/**
 * Compact currency for tight chips: $13,137.60 -> $13.1K, $1,234,567 -> $1.2M.
 * Small values keep full precision so prices still read normally.
 */
export function formatCompactCurrency(value: number, currency = 'USD'): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  // The currency's own sign ("$", "A$", "£"); a code Lyra could not tell gets none, as formatCurrency does.
  const mark = /^[A-Z]{3}$/.test(currency) ? formatCurrency(0, currency).replace(/[\d.,\s]/g, '') : '';
  if (abs >= 1_000_000) return `${sign}${mark}${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}${mark}${(abs / 1_000).toFixed(1)}K`;
  return formatCurrency(value, currency);
}

/** Puts "US" before a US dollar sign, wherever the minus is: "-$58" is "-US$58". Any other currency has its own sign already. */
const withUs = (plain: string, currency: string): string => (currency === 'USD' ? plain.replace('$', 'US$') : plain);

/**
 * What a share costs, or what is held in it: "US$182.40", "A$45.10". A US figure says "US", since it is read beside
 * totals in Australian dollars, where a bare "$" can be taken for either. A currency Lyra could not tell stays a
 * plain number. On one row the price, the cost and the value all come from here or from the two under it, so they
 * never disagree.
 */
export function formatSharePrice(value: number, currency: string): string {
  return withUs(formatCurrency(value, currency), currency);
}

/** The same in whole money, for what a holding is worth: "US$10,078", "-US$58". */
export function formatWholeMoney(value: number, currency: string): string {
  return withUs(formatWholeCurrency(value, currency), currency);
}

/** The same for a tight chip: "US$13.1K". */
export function formatCompactMoney(value: number, currency: string): string {
  return withUs(formatCompactCurrency(value, currency), currency);
}

/** A price or level in its listing's currency: BHP.AX in A$, a US name in US$, any other a plain number. */
export function formatListingPrice(value: number, symbol: string): string {
  return formatSharePrice(value, tradeCurrency(symbol));
}

/**
 * The bar size the scan itself stores. Solo has no scan: it scores daily bars in the browser ('1D'). An
 * account's worker scans about every 30 minutes and stores the run's own timeframe (hourly bars, '1H', by
 * default) - the bars alerts use. The score the screens show is recomputed on daily bars when prices can be
 * read (see ACCOUNT_BARS_NOTE), so name this only as what the scan stores, never as what the score is.
 */
export function scanTimeframe(data: { mode?: string; latestRun: { timeframe: string } }): string {
  return data.mode === 'solo' ? '1D' : data.latestRun.timeframe.toUpperCase();
}

/**
 * The bars the scores on screen were worked out from: daily where the live recompute ran (`scoredOn`), else the
 * stored scan's own. `onScan` counts the names still showing a stored score on other bars than that.
 */
export function scoreTimeframe(data: {
  mode?: string;
  latestRun: { timeframe: string };
  signals: ReadonlyArray<{ score: number | null; sample?: boolean; scoredOn?: 'daily' | 'hourly' }>;
}): { timeframe: string; onScan: number } {
  const stored = scanTimeframe(data);
  const scored = data.signals.filter((signal) => signal.score !== null && !signal.sample);
  const daily = scored.filter((signal) => signal.scoredOn === 'daily').length;
  return daily === 0 || stored === '1D' ? { timeframe: stored, onScan: 0 } : { timeframe: '1D', onScan: scored.length - daily };
}

/** The one true sentence about which bars an account's numbers come from. Used wherever both are on screen. */
export const ACCOUNT_BARS_NOTE = 'Alerts use the hourly scan; the score shown is recomputed on daily bars.';

export function relativeTime(isoDate: string | null): string {
  if (!isoDate) {
    return 'Not sent yet';
  }

  const date = new Date(isoDate);
  // Future instants read "in 10 hours", not "10 hours ago" - the unconditional suffix
  // inverted calendar events admitted by the wire's grace window (2026-08-11 audit).
  if (date.getTime() > Date.now()) {
    return `in ${formatDistanceToNowStrict(date)}`;
  }

  return `${formatDistanceToNowStrict(date)} ago`;
}

export function statusLabel(status: SignalStatus): string {
  const labels: Record<SignalStatus, string> = {
    strong_setup: 'Strong Setup',
    watchlist_setup: 'Watchlist Setup',
    no_signal: 'No Signal',
    weakening: 'Weakening',
    invalidated: 'Invalidated',
    overextended: 'Overextended',
  };

  return labels[status];
}

export function statusClass(status: SignalStatus): string {
  const classes: Record<SignalStatus, string> = {
    strong_setup: 'border-[#1d7f55] bg-[#0d251b] text-[#43d18b]',
    watchlist_setup: 'border-[#9a6a1f] bg-[#2a1f0f] text-[#f3a33a]',
    no_signal: 'border-[#263241] bg-[#121923] text-[#8190a0]',
    weakening: 'border-[#854d0e] bg-[#2a1f0f] text-[#f8c46b]',
    invalidated: 'border-[#7f1d1d] bg-[#2b1214] text-[#ff6b6b]',
    overextended: 'border-[#7f1d1d] bg-[#2b1214] text-[#ff6b6b]',
  };

  return classes[status];
}

/** Green up, red down, grey for no move - and grey for a change that is not known (null). */
export function toneClass(value: number | null): string {
  if (value === null) {
    return 'text-[#8190a0]';
  }

  if (value > 0) {
    return 'text-[#43d18b]';
  }

  if (value < 0) {
    return 'text-[#ff6b6b]';
  }

  return 'text-[#8190a0]';
}

export function trendArrow(value: number): string {
  if (value > 0) {
    return '↑';
  }

  if (value < 0) {
    return '↓';
  }

  return '→';
}

/**
 * Display form of a ticker symbol: trims the ASX exchange suffix so a holding
 * stored as "CBA.AX" (the full symbol is kept for data/fetching) reads simply as
 * "CBA". US class-share dots (e.g. BRK.B) are preserved - only ".AX" is stripped.
 */
export function displaySymbol(symbol: string): string {
  return symbol.replace(/\.AX$/i, '');
}

/** How often a setup score moves. Without a database nothing is scanned - scores come from daily bars. */
export function scoreCadence(noDatabase: boolean): string {
  return noDatabase ? 'Recomputed from daily prices.' : 'Scanned about twice an hour; the score shown is recomputed on daily bars.';
}

/**
 * The same, as the short words a source line under a list carries (no full stop: the line joins its
 * parts). Solo has no scan, so it keeps its own true words.
 */
export function scoreCadenceShort(noDatabase: boolean): string {
  return noDatabase ? 'Scores are recomputed from daily prices' : 'Scores update twice an hour';
}

/**
 * When something was read, as a clock time: "at 3:42 pm", or "on 9 Dec at 3:42 pm" when that was
 * not today. Unlike a relative time it stays true however long the page is left open. The zone is
 * the reader's own unless one is given.
 */
export function clockTime(isoDate: string, now: Date = new Date(), timeZone?: string): string {
  const read = new Date(isoDate);
  const day = (instant: Date) => instant.toLocaleDateString('en-CA', { timeZone });
  // Some runtimes put a narrow no-break space before am/pm; a plain space reads the same everywhere.
  const time = read.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone }).replace(/[\u00a0\u202f]/g, ' ');
  if (day(read) === day(now)) return `at ${time}`;
  return `on ${read.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone })} at ${time}`;
}

/** A volume ratio as ONE figure everywhere: two decimals and an "x" ("0.05x"). Rounding it to one decimal on one screen and two on another made the same reading look like two. */
export function formatVolumeRatio(value: number): string {
  return Number.isFinite(value) ? `${formatNumber(value, 2)}x` : '-';
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** An exchange session day (YYYY-MM-DD, already the exchange's own date) as "Wed 9 Dec". No zone conversion: it is a calendar day, not an instant. */
export function formatSessionDay(day: string | null | undefined): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day ?? '');
  if (!match) return '';
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return `${WEEKDAYS[date.getUTCDay()]} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
}

/** What a company is valued at, from billions of dollars: "$4.45T", "$12.3B", "$850M". */
export function formatMarketCap(billions: number): string {
  if (billions >= 1000) return `$${(billions / 1000).toFixed(2)}T`;
  if (billions >= 1) return `$${billions.toFixed(1)}B`;
  return `$${(billions * 1000).toFixed(0)}M`;
}
