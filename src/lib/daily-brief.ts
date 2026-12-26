import { bookOf, onePerName } from '@/lib/portfolio-totals';
import type { DashboardData } from '@/types/scanner';
import type { MarketContextSnapshot } from '@/lib/market-context';
import { formatPercent, formatSessionDay, formatSignedNumber, formatSignedPercent, statusLabel } from '@/lib/format';
import { byScoreDesc, changeText, isKnown } from '@/lib/score-words';
import { currencyLabel } from '@/lib/money-named';

/**
 * Daily Brief - a plain-English synthesis of today's scan.
 *
 * This is DETERMINISTIC on purpose (per the product doctrine: backend is truth, AI is
 * interpretation). It reads the real signal/portfolio/watchlist/market state and states
 * the facts - no model call, no network, works offline and for free.
 *
 * It is also the seam for the AI layer: when AI is enabled (Account → AI assistance),
 * these same facts become the grounding context handed to the model to phrase, so the
 * AI can never invent numbers that aren't in `buildDailyBrief`.
 */

export type BriefTone = 'pos' | 'neg' | 'warn' | 'neutral';

export interface BriefLine {
  label: string;
  text: string;
  tone: BriefTone;
  /** The ticker this line is about, if any - makes the line click through to its analysis. */
  symbol?: string;
}

export interface DailyBrief {
  headline: string;
  regimeLabel: string;
  regimeTone: BriefTone;
  lines: BriefLine[];
}

const COUNT_WORDS = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];

/**
 * The two sentences Home shows (home-widgets-markets.html): how the reader's book moved over the latest
 * session, and how many of the names they hold report today. A move that could not be read is said, never
 * drawn as no move; a calendar that was not read (`reporting` null) leaves its sentence out. With none
 * reporting, the sentence says what the calendar shows: it may hold no date for a name it does not cover.
 */
export function bookBriefSentences({
  pct,
  session,
  reporting,
}: {
  /** The book's move over the session in percent, or null when any holding's move is missing. */
  pct: number | null;
  session: { open: boolean; day: string } | null;
  /** How many held names report today, or null when the calendar was not read. */
  reporting: number | null;
}): string[] {
  const when = session === null ? "over each holding's latest session" : session.open ? 'so far today' : `on ${session.day}`;
  const size = pct === null ? null : Math.abs(pct).toFixed(2);
  const moved =
    pct === null || size === null
      ? "Your book's move could not be read."
      : size === '0.00'
        ? `Your book did not move ${when}.`
        : `Your book ${pct > 0 ? 'rose' : 'fell'} ${size}% ${when}.`;
  if (reporting === null) return [moved];
  if (reporting === 0) return [moved, 'The calendar shows none of your names reporting today.'];
  const count = COUNT_WORDS[reporting] ?? String(reporting);
  return [moved, `${count} ${reporting === 1 ? 'name' : 'names'} you hold ${reporting === 1 ? 'reports' : 'report'} today.`];
}

const REGIME_LABEL: Record<MarketContextSnapshot['regime'], string> = {
  risk_on: 'Risk-on',
  neutral: 'Neutral',
  risk_off: 'Risk-off',
};

const REGIME_TONE: Record<MarketContextSnapshot['regime'], BriefTone> = {
  risk_on: 'pos',
  neutral: 'neutral',
  risk_off: 'neg',
};

const RISK_FLAGS: ReadonlyArray<string> = ['overextended', 'elevated_risk', 'invalidated'];

/** `direct` is `directCallsAllowed`'s answer: only then may the risk line say what to do. */
export function buildDailyBrief(data: DashboardData, market: MarketContextSnapshot, direct = false): DailyBrief {
  const lines: BriefLine[] = [];

  // A row the no-account screen kept from the authored sample (its live recompute failed) is not
  // today's figure: it is never counted as a setup or named as the lead.
  const signals = data.signals.filter((signal) => !signal.sample);
  const strongSetups = signals
    .filter((signal) => signal.status === 'strong_setup')
    .sort(byScoreDesc);
  // Only a name with a score can lead: a scoreless row is never named at "0/100".
  const topSetup = [...strongSetups, ...[...signals].sort(byScoreDesc)].find((signal) => isKnown(signal.score));

  const holdings = data.portfolio;
  const book = bookOf(data);

  // Headline
  const setupCount = strongSetups.length;
  const setupClause = setupCount > 0
    ? `${setupCount} strong setup${setupCount > 1 ? 's' : ''} on the radar`
    : 'No strong setups on the radar right now';
  const bookClause = Number.isFinite(book.pnlPct) && !book.holdings.some((h) => h.splitCheck)
    ? ` · your ${book.note ? (currencyLabel(book.currency) ? `priced ${book.currency} holdings are` : 'priced holdings are') : book.gainNote ? 'holdings with a cost saved are' : 'book is'} ${formatSignedPercent(book.pnlPct)} unrealised`
    : '';
  const headline = `${setupClause}${bookClause}.`;

  // Market backdrop
  const marketRead = market.source !== 'unavailable';
  const regimeLabel = marketRead ? REGIME_LABEL[market.regime] : 'Market unavailable';
  const regimeTone = marketRead ? REGIME_TONE[market.regime] : ('neutral' as const);
  const nasdaq = market.nasdaqChangePct;
  const vix = market.vixPrice;
  // Sample market figures are examples, not today's market: the sentence says so itself, so a
  // brief read on its own never restates them as fact (row 454, V4-129).
  const read = [
    ...(nasdaq != null ? [{ words: `Nasdaq ${formatSignedPercent(nasdaq)}`, day: market.days?.nasdaq }] : []),
    ...(vix != null ? [{ words: `VIX ${vix.toFixed(1)}`, day: market.days?.vix }] : []),
  ];
  // Real figures name their exchange's own day and whose they are: once where they share a day, else one by one.
  const dated = (day: string | undefined) => (formatSessionDay(day) ? `on ${formatSessionDay(day)}` : '(day not known)');
  const oneDay = read.every((each) => each.day === read[0]?.day);
  const words = market.source !== 'live' ? read.map((each) => each.words).join(', ')
    : `${oneDay ? `${read.map((each) => each.words).join(', ')} ${dated(read[0]?.day)}` : read.map((each) => `${each.words} ${dated(each.day)}`).join(', ')}, from Yahoo Finance`;
  const figures = marketRead && read.length > 0 ? ` - ${words}` : '';
  lines.push({
    label: 'Market',
    text: !marketRead
      ? 'Market data unavailable just now.'
      : market.source === 'sample'
        ? `Sample market figures, not today's${figures} - no live market read here.`
        : `${regimeLabel} backdrop${figures}.`,
    tone: regimeTone,
  });

  // Leading setup
  if (topSetup) {
    lines.push({
      label: 'Lead setup',
      // Names the session it read where the read knows it, so Home and /updates can be checked against each other (row 639).
      text: `${topSetup.symbol} leads at ${topSetup.score}/100 (${changeText(topSetup.scoreDelta, topSetup.score)}) - ${statusLabel(topSetup.status).toLowerCase()}${formatSessionDay(topSetup.scoredDay) ? `, on the ${formatSessionDay(topSetup.scoredDay)} close` : ''}.`,
      tone: !isKnown(topSetup.scoreDelta) ? 'neutral' : topSetup.scoreDelta >= 0 ? 'pos' : 'neg',
      symbol: topSetup.symbol,
    });
  }

  // Biggest mover in the book
  if (holdings.length > 0) {
    const names = onePerName(holdings);
    // A first scan has no change to report, so it is never the book's mover.
    const moved = names.flatMap((h) => (isKnown(h.scoreDelta) && Math.round(h.scoreDelta) !== 0 ? [{ ...h, scoreDelta: h.scoreDelta }] : []));
    const mover = moved.sort((a, b) => Math.abs(b.scoreDelta) - Math.abs(a.scoreDelta))[0];
    if (mover) {
      const rising = mover.scoreDelta > 0;
      lines.push({
        label: 'Your book',
        text: `${mover.symbol} ${rising ? 'is strengthening' : 'is cooling'} (${formatSignedNumber(mover.scoreDelta, 0)}) - ${statusLabel(mover.signalStatus).toLowerCase()}.`,
        tone: rising ? 'pos' : 'neg',
        symbol: mover.symbol,
      });
    }

    const flagged = names.filter((holding) => RISK_FLAGS.includes(holding.riskState));
    if (flagged.length > 0) {
      lines.push({
        label: 'Risk watch',
        // Each name carries its own state: the first one's was once given to all of them.
        text: `${flagged.map((h) => `${h.symbol} flagged ${h.riskState.replaceAll('_', ' ')}`).join(', ')}${direct ? ' - review exposure before adding' : ''}.`,
        tone: 'warn',
        symbol: flagged[0].symbol,
      });
    }
  }

  // Watchlist: read from the same rule state the watchlist page and "Next best actions" use, so
  // the brief never calls a name 11.5% away while the next card says it reached its level (row 454, V4-130).
  const reached = data.watchlist.filter((item) => item.triggerState === 'triggered');
  const measured = data.watchlist.filter((item) => item.triggerState !== 'triggered' && Number.isFinite(item.distanceToTarget));
  if (reached.length > 0) {
    const names = reached.map((item) => item.symbol);
    lines.push({
      label: 'Watchlist',
      text: `${names.length === 1 ? `${names[0]} has` : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} have`} reached the level you set.`,
      tone: 'neutral',
      symbol: names[0],
    });
  } else if (measured.length > 0) {
    const nearest = [...measured].sort((a, b) => Math.abs(a.distanceToTarget) - Math.abs(b.distanceToTarget))[0];
    if (nearest) {
      lines.push({
        label: 'Watchlist',
        text: `${nearest.symbol} is closest to the level you set - ~${formatPercent(Math.abs(nearest.distanceToTarget))} away.`,
        tone: 'neutral',
        symbol: nearest.symbol,
      });
    }
  }

  // Discipline reminder
  lines.push({
    label: 'Reminder',
    text: 'Research only - Lyra never trades for you. A setup is a reading of the data, not a call to act.',
    tone: 'neutral',
  });

  return { headline, regimeLabel, regimeTone, lines };
}
