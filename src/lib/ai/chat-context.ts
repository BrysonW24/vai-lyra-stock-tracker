/**
 * Chat grounding + tone. Consolidates the deterministic state from across the app (the same
 * facts the surfaces show - holdings, watchlist, signals, prime setups, catalysts, macro)
 * into a compact CONTEXT block for the copilot, and derives a response tone from the user's
 * onboarding profile. The model phrases; it never invents a number or gives advice.
 */
import { currencyOf, isPriced, totalsByCurrency, NO_COST, hasCost, splitCaveat, gainNotes, onePerName, uniqueNames } from '@/lib/portfolio-totals';
import { ipoGrounding } from '@/lib/ai/ipo-facts';
import { calendarGrounding } from '@/lib/ai/calendar-facts';
import { economyGrounding } from '@/lib/ai/prompts/economy-facts';
import type { EconomyRead } from '@/lib/economy/types';
import type { CalendarDataset } from '@/lib/calendar-live';
import type { IpoDataset } from '@/lib/ipos-live';
import { tradingCurrency } from '@/lib/fx';
import type { DashboardData, PortfolioHolding, SignalRow } from '@/types/scanner';
import type { MarketContextSnapshot } from '@/lib/market-context';
import { SAMPLE_MACRO_LINE, catalystListLines, scanBasisLine, screenLine } from '@/lib/ai/scan-basis';
import { dataSourceWords } from '@/lib/data-source-words';
import { isStrongSetup, strongSetups } from '@/lib/strong-setups';
import { moveDayWords } from '@/lib/home-words';
import { watchReasons } from '@/lib/watch-reasons';
import type { CloseSetups } from '@/lib/updates/solo-read';
import { sessionLabel } from '@/lib/updates/view';
import { derivePrimeSetups } from '@/lib/prime-setups';
import { plainStatus } from '@/lib/ai/plain-signal-words';
import { NEAR_LOW_PCT, RSI_BAND, VOLUME_CONFIRMS, rsiBandWord } from '@/lib/reading-words';
import { formatCurrency, formatNumber, formatSignedPercent, formatVolumeRatio } from '@/lib/format';
import { notedRisk, riskLine } from '@/lib/ai/small-company-risk';
import { RESEARCH_AS_OF } from '@/lib/research-as-of';
import { WATCHLIST_UNSEEN } from '@/lib/ai/watchlist-claims';
import { THEME_COMPANIES, getTheme, getNodesForTheme, quarterEnded, fundStatusWords, type FundFilingsStatus, type StoredFundMove } from '@/lib/world-radar';
import { buildEmergenceShortlist, LIFECYCLE_LABEL, REAL_BACKING_ONLY } from '@/lib/small-cap-lifecycle';
import { companyChainPosition } from '@/lib/value-chain';
import { buildSignalIntelligence, topConvergence, type SignalConvergence } from '@/lib/signal-intelligence';
import { buildScoreBreakdown } from '@/lib/score-breakdown';
import { byScoreDesc, isKnown, knownScores, scorePhrase, scoreText } from '@/lib/score-words';
import { currencyLabel, currencyWord } from '@/lib/money-named';
// Listings are not read here: the bundled IPO file is a sample, and a hand-typed price must never reach the AI as "now".
// Listings reach the AI through ipo-facts.ts (the stored table only), not from the bundled file.

/**
 * Editorial thematic context for the user's OWN symbols - a static join over the already-compiled
 * content layer (themes -> supply-chain bottleneck -> falsifier, plus IPO reference). This is the
 * deterministic-first grounding upgrade: no model call, the curated thesis/bottleneck/IPO data we
 * already build on every compile is simply joined onto the holdings/watchlist the AI is discussing.
 */
function buildThematicContext(symbols: string[]): string {
  const lines: string[] = [];
  const seen = new Set<string>();
  for (const raw of symbols) {
    const symbol = raw.toUpperCase();
    if (seen.has(symbol)) continue;
    seen.add(symbol);

    const company = THEME_COMPANIES.find((c) => c.symbol === symbol);
    if (!company) continue;

    const parts: string[] = [];
    if (company) {
      const theme = getTheme(company.theme);
      if (theme) {
        parts.push(`theme "${theme.name}" (${theme.maturity}, momentum ${Math.round(theme.momentum)}/100): ${theme.thesis}`);
        const topNode = getNodesForTheme(company.theme)
          .slice()
          .sort((a, b) => b.bottleneck - a.bottleneck)[0];
        if (topNode && topNode.bottleneck >= 55) {
          parts.push(`Key bottleneck - ${topNode.name} (${topNode.bottleneck}/100): ${topNode.whyItMatters}`);
        }
        if (theme.falsifier) parts.push(`Falsifier: ${theme.falsifier}`);
        parts.push(`exposure: ${company.exposure}.`);
      }
    }
    if (parts.length) lines.push(`- ${symbol}: ${parts.join(' ')}`);
  }
  return lines.length ? `THEMATIC CONTEXT (editorial, for your symbols):\n${lines.join('\n')}` : '';
}

/**
 * Small-cap EMERGENCE grounding - makes the flagship's lifecycle + backing + value-chain signals
 * first-class to the AI, so it can answer "which small caps are early and backed?", "who funds X?",
 * or "trace X back to raw materials" from the same deterministic engine the /small-caps page renders.
 * Compact by design: the shortlist plus each name's stage, backing kinds, and upstream raw materials.
 */
export function buildEmergenceGrounding(momentumBySymbol: Record<string, number> = {}, fundMoves: StoredFundMove[] = [], fundStatus: FundFilingsStatus = 'read'): string {
  // Real backing only. An answer must never state an example row as a fact, so which names are listed, their order,
  // their stage and their emergence figure all come from the research and stored filings alone.
  const shortlist = buildEmergenceShortlist(momentumBySymbol, 8, fundMoves, REAL_BACKING_ONLY);
  if (shortlist.length === 0) return '';
  const lines: string[] = ['SMALL-CAP EMERGENCE SHORTLIST (early + backed, deterministic - research only, never advice):'];
  const noFunds = fundStatusWords(fundStatus);
  if (noFunds) lines.push(`NOTE: ${noFunds}, so fund backing below is unknown, not absent. Do not say no fund backs a name.`);
  for (const c of shortlist) {
    const backers: string[] = [];
    if (c.backing.government) backers.push('government');
    if (c.backing.bigTech) backers.push('big-tech');
    if (c.backing.smartMoney) backers.push(`a tracked fund's SEC filing (${c.backing.smartMoneyPeriod ? quarterEnded(c.backing.smartMoneyPeriod) : 'latest'})`);
    const pos = companyChainPosition(c.symbol);
    const materials = pos?.rawMaterials.slice(0, 4).map((r) => r.name).join(', ');
    lines.push(
      `- ${c.symbol} (${c.name}): ${LIFECYCLE_LABEL[c.stage]} stage in ${c.themeName}, emergence ${c.emergence.total}/100, ` +
        `backed by ${backers.length ? backers.join(' + ') : noFunds ? 'none disclosed (fund backing unknown)' : 'none disclosed'}${c.backing.heldBy?.length ? `; still held by ${c.backing.heldBy.slice(0, 3).map((h) => `${h.fund} (${quarterEnded(h.periodEnd)})`).join(', ')}, which is not a new buy` : ''}${materials ? `; upstream raw materials: ${materials}` : ''}.`,
    );
  }
  // The notes' own month, and what could go wrong with each: an answer that names one says its risk (small-company-risk.ts).
  lines.push(`These stages and backers are from Lyra's notes of ${RESEARCH_AS_OF}, not from today.`);
  for (const c of shortlist) {
    const risk = notedRisk(c);
    if (risk) lines.push(riskLine(risk));
  }
  return lines.join('\n');
}

/**
 * Cross-signal CONVERGENCE grounding - the intelligence layer's "where attention belongs now" read.
 * Surfaces the names where multiple INDEPENDENT signals (government backing, capital, institutional
 * buying, bottleneck exposure, momentum) line up. This is the deterministic "most effective data
 * points" selection made first-class to the AI so chat/brief can answer "what's converging and why".
 */
/** A dated signal older than this is not quoted as current (row 541). */
export const CONVERGENCE_FRESH_DAYS = 45;

function plainDay(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? iso : new Intl.DateTimeFormat('en-AU', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }).format(d);
}

/** One convergence as the chat is given it. Old or undated: the date and that it is old, never a score. */
export function convergenceLine(c: Pick<SignalConvergence, 'entity' | 'name' | 'themeName' | 'kinds' | 'convergenceScore' | 'latestDate'>, nowMs: number): string {
  const who = `${c.entity} (${c.name}, ${c.themeName})`;
  if (c.latestDate !== undefined) {
    const ageDays = (nowMs - Date.parse(c.latestDate)) / 86_400_000;
    // An unparseable date is not known to be fresh, so it counts as old.
    if (!(ageDays <= CONVERGENCE_FRESH_DAYS)) {
      const known = !Number.isNaN(Date.parse(c.latestDate));
      return `- ${who}: ${known ? `the last read I have is from ${plainDay(c.latestDate)}, which is older than ${CONVERGENCE_FRESH_DAYS} days` : 'the date of the last read is not known'}; there is no current conviction score. Do not quote one.`;
    }
  }
  return `- ${who}: conviction ${c.convergenceScore}/100 (this is not its score) from ${c.kinds.length} independent signals [${c.kinds.join(', ')}]${c.latestDate ? `, latest ${c.latestDate}` : ''}.`;
}

export function buildConvergenceGrounding(momentumBySymbol: Record<string, number> = {}, nowMs: number = Date.now(), fundMoves: StoredFundMove[] = [], fundStatus: FundFilingsStatus = 'read'): string {
  // Real backing only, as the shortlist above: an example award must not lift a figure quoted as a reading.
  const intel = buildSignalIntelligence(momentumBySymbol, nowMs, fundMoves, REAL_BACKING_ONLY);
  // A sample or seed convergence is never a reading: only names with a live signal behind them are quoted.
  const top = topConvergence(intel, 6, 2).filter((c) => c.freshness === 'live');
  if (top.length === 0) return '';
  const lines: string[] = [
    `SIGNAL CONVERGENCE (deterministic cross-signal intelligence - ${intel.stats.dataPoints} data points across ${intel.stats.entities} names, ${intel.stats.liveDataPoints} live; research only):`,
  ];
  const noFunds = fundStatusWords(fundStatus);
  if (noFunds) lines.push(`NOTE: ${noFunds}, so institutional buying below is unknown, not absent. Do not say no fund backs a name.`);
  for (const c of top) lines.push(convergenceLine(c, nowMs));
  return lines.join('\n');
}

export interface ChatProfile {
  displayName?: string;
  experienceLevel?: string;
  tradedBefore?: string;
  /** 'conservative' | 'balanced' | 'aggressive' | 'experimental' if known. */
  riskComfort?: string;
  /** How a brand-new user asked to be taught, from onboarding: shapes brevity vs step-by-step. */
  beginnerLearningStyle?: string;
}

/** A one-line tone instruction so answers resonate with how the user invests. */
export function deriveTone(profile?: ChatProfile): string {
  const risk = profile?.riskComfort;
  const isBeginner = profile?.tradedBefore === 'no' || profile?.experienceLevel === 'beginner';
  const style = profile?.beginnerLearningStyle;

  // A beginner who asked for "just the signal" wants brevity over teaching. Honour their stated
  // preference rather than defaulting every beginner to the same warm-explainer voice.
  if (isBeginner && style === 'just_signal') {
    return 'TONE: brief and plain - lead with the answer in one or two sentences, define a term only if essential, and skip the teaching unless they ask for it.';
  }
  if (risk === 'conservative') return 'TONE: cautious and protective - lead with risk and downside, never pressure, prefer "consider" over "do".';
  if (risk === 'aggressive' || risk === 'experimental') return 'TONE: direct and decisive - get to the point fast, the user wants conviction, not hand-holding.';
  if (isBeginner) {
    if (style === 'step_by_step') return 'TONE: warm and plain-English - define any jargon, assume little prior knowledge, and lay guidance out as short numbered steps.';
    return 'TONE: warm and plain-English - define any jargon, assume little prior knowledge.';
  }
  if (profile?.experienceLevel === 'professional' || profile?.experienceLevel === 'advanced') return 'TONE: concise and technical - assume fluency, skip the basics.';
  return 'TONE: clear, calm and balanced.';
}

/** A price in the share's own currency, from its listing. A bare figure when Lyra cannot name it. */
function inListingCurrency(symbol: string, value: number): string {
  const currency = tradingCurrency(symbol);
  return currency ? formatCurrency(value, currency) : `${value.toLocaleString('en-US', { maximumFractionDigits: 2 })} (exchange currency)`;
}

/** When a price was read, from its own record. Said plainly when the record carries no time. */
function priceReadAt(stored: string | undefined): string {
  const at = new Date(stored ?? '');
  if (Number.isNaN(at.getTime())) return 'time of reading not stored';
  const parts = new Intl.DateTimeFormat('en-AU', {
    timeZone: 'Australia/Sydney', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  return `read ${part('day')} ${part('month')} ${part('year')}, ${part('hour')}:${part('minute')} Sydney time`;
}

export type WatchLevel = 'adjusted' | 'before_split' | 'unavailable';

const LEVEL_WORDS: Record<WatchLevel, string> = {
  adjusted: ' (their level, adjusted for a share split)',
  before_split: ', their price target was set before a share split and is not checked: say it needs setting again, and give no figure or distance for it',
  unavailable: ', share split history is unavailable so their price target is not checked: give no figure or distance for it',
};

export interface SoloDeviceContext {
  /**
   * The reader chose NOT to send their book with this question (the default when a free model
   * answers a no-account reader). Holdings, watchlist and capital are then empty, and the model is
   * told it cannot see them rather than that there are none.
   */
  withheld?: boolean;
  /** `split` marks a record that could not be read across a share split: it is given no value. */
  holdings: Array<{ symbol: string; quantity: number; averageBuyPrice: number; split?: 'unchecked' | 'unclear' }>;
  /** `level` says what a share split did to the target; an unchecked one is sent with no price. */
  watchlist: Array<{ symbol: string; targetBuyPrice?: number; level?: WatchLevel }>;
  capital?: {
    baseCurrency?: string;
    cashAvailable?: number;
    monthlyContribution?: number;
    maxPositionSizePct?: number;
    primaryOutcome?: string;
  };
}

/**
 * Browser-local Solo state, forwarded for this one request and never stored: always with the
 * reader's own key, and with Lyra's free model only when they have switched on "include my book"
 * (otherwise the request says `withheld` and carries none of it). The hosted demo dataset is still
 * useful for signal maths, catalysts and macro, but it must not impersonate the user's own book.
 * This block is appended after scan grounding so its precedence is explicit to the model.
 */
export function buildSoloDeviceGrounding(context: SoloDeviceContext, data: DashboardData): string {
  if (context.withheld) {
    return [
      "SOLO DEVICE DATA: this reader keeps their holdings, watchlist and cash on their own device and has NOT shared them with you. You cannot see their book. Any HOLDINGS, WATCHLIST or cash figures above are not theirs - ignore them.",
      'If they ask about their own holdings, positions, profit or cash, say plainly that you cannot see their book in this chat, and that they can switch on "Include my book" under the message box, or add their own key in AI settings. Then answer from the scan what you can. If they describe a trade they made, send them to the trade log (Trades page), which takes a fee and a date - never leave them at "I cannot see the details".',
    ].join('\n');
  }
  const sigBy = new Map(data.signals.map((signal) => [signal.symbol, signal]));
  const lines = [
    'SOLO DEVICE DATA (authoritative for this user; ignore sample HOLDINGS, WATCHLIST and cash above when they conflict; transient request context, never a server-side account record):',
  ];

  if (context.holdings.length === 0) {
    lines.push('HOLDINGS: none added on this device.');
  } else {
    const rows = context.holdings.map((holding) => {
      const signal = sigBy.get(holding.symbol);
      // Only a scanned price is a price. What the reader paid is never put in its place.
      const price = !holding.split && signal && signal.close > 0 ? signal.close : null;
      return { holding, signal, price, value: price === null ? null : price * holding.quantity, currency: tradingCurrency(holding.symbol) };
    });
    // One total per currency: Australian and US dollars are never added together.
    const totals = new Map<string, number>();
    for (const { currency, value } of rows) {
      if (currency && value !== null) totals.set(currency, (totals.get(currency) ?? 0) + value);
    }
    const doubted = rows.filter((row) => row.holding.split).map((row) => row.holding.symbol);
    const unpriced = rows.filter((row) => row.price === null && !row.holding.split).map((row) => row.holding.symbol);
    const unnamed = rows.filter((row) => !row.currency && row.price !== null).length;
    const wholeBook = totals.size === 1 && unnamed === 0 && unpriced.length === 0 && doubted.length === 0;
    if (wholeBook) {
      const [[currency, total]] = [...totals];
      lines.push(`HOLDINGS (device-local book ${formatCurrency(total, currency)} at last scanned prices):`);
    } else {
      lines.push(
        'HOLDINGS (device-local, totalled per currency at last scanned prices. No exchange rate is applied here: never add totals together, and never state one total for the whole book unless it is given):',
        ...[...totals].map(([currency, total]) => `${currencyLabel(currency) ? `${currency} holdings` : `Holdings in ${currencyWord(currency)},`} with a price total ${formatCurrency(total, currency)}.`),
      );
      if (unpriced.length) lines.push(`No current price is available for ${unpriced.join(', ')}: left out of every total and weight above and below. Say so when you state a total.`);
      if (doubted.length) lines.push(`The value of ${doubted.join(', ')} may not account for a share split: left out of every total and weight. Say so, and never work one out.`);
      if (unnamed) lines.push(`${unnamed} holding${unnamed === 1 ? ' is' : 's are'} in a currency Lyra cannot name and in no total.`);
    }
    lines.push('A last scanned price may be hours or days old: never call it the current or live price.');
    for (const { holding, signal, price, value, currency } of rows.slice(0, 30)) {
      const total = currency ? (totals.get(currency) ?? 0) : 0;
      // A share of a total that is missing a split holding would be too high, so none is given.
      const weight = value !== null && total > 0 && !doubted.length ? `weight ${Math.round((value / total) * 100)}%${wholeBook ? '' : ` of the priced${currencyLabel(currency) ? ` ${currency}` : ''} holdings only`}, ` : '';
      const priced = holding.split
        ? 'may not account for a share split, so no value, '
        : price === null || value === null
        ? 'no current price available, '
        : `last scanned price ${inListingCurrency(holding.symbol, price)} (${priceReadAt(signal?.lastUpdated)}), value ${inListingCurrency(holding.symbol, value)}, `;
      lines.push(
        `- ${holding.symbol}: ${holding.quantity.toLocaleString('en-US', { maximumFractionDigits: 4 })} shares, ` +
          `${holding.averageBuyPrice > 0 ? `average ${inListingCurrency(holding.symbol, holding.averageBuyPrice)}` : 'no cost saved (so no gain or return is known)'}, ${priced}` +
          `${weight}${signal ? `${scorePhrase(signal.score, signal.scoreDelta)}, ${plainStatus(signal.status)}` : 'no scan signal available'}.`,
      );
    }
  }

  if (context.watchlist.length === 0) {
    lines.push("WATCHLIST: none added on this device. The names in TOP SIGNALS are the scan's, not the reader's watchlist: never call one a watchlist entry.");
  } else {
    lines.push('WATCHLIST (device-local):');
    for (const item of context.watchlist.slice(0, 30)) {
      const signal = sigBy.get(item.symbol);
      const target =
        typeof item.targetBuyPrice === 'number' && item.targetBuyPrice > 0
          ? `, target ${inListingCurrency(item.symbol, item.targetBuyPrice)}`
          : '';
      lines.push(
        `- ${item.symbol}${target}${item.level ? LEVEL_WORDS[item.level] : ''}${signal ? `, ${scorePhrase(signal.score, signal.scoreDelta)}, RSI ${Math.round(signal.rsi)}, ${plainStatus(signal.status)}` : ', no scan signal available'}.`,
      );
    }
  }

  if (context.capital) {
    // No saved currency is never read as US dollars: the amount goes as a number, with that said.
    const currency = context.capital.baseCurrency && /^[A-Z]{3}$/.test(context.capital.baseCurrency) ? context.capital.baseCurrency : null;
    const money = (amount: number) => (currency ? formatCurrency(amount, currency) : `${formatNumber(amount, 2)} (currency not saved)`);
    const details = [
      typeof context.capital.cashAvailable === 'number'
        ? `cash ${money(context.capital.cashAvailable)}`
        : null,
      typeof context.capital.monthlyContribution === 'number'
        ? `monthly contribution ${money(context.capital.monthlyContribution)}`
        : null,
      typeof context.capital.maxPositionSizePct === 'number'
        ? `max position ${context.capital.maxPositionSizePct}%`
        : null,
      context.capital.primaryOutcome ? `outcome ${context.capital.primaryOutcome}` : null,
    ].filter(Boolean);
    if (details.length) lines.push(`OPERATING CONTEXT (device-local): ${details.join(', ')}.`);
  }

  return lines.join('\n');
}

/** Compact, structured snapshot of the user's world for grounding. Numbers come from the scan. */
/**
 * Solo's market lines. The strip on screen is a sample; the read Updates shows is not: it is the last
 * US session of the names Lyra lists, worked out by code from public closing prices.
 */
function soloMarketLines(close: CloseSetups | null): string[] {
  const never = "Never call Lyra's scores, prices or this read sample, placeholder or illustrative.";
  if (!close?.figures?.length) {
    return [
      `MACRO: the market strip on screen is SAMPLE data - quote nothing from it. Solo has no market read to answer from right now. If asked about the market, say plainly that the market read is not available in Solo right now and that the strip on screen is sample. ${never}`,
    ];
  }
  return [
    `MACRO: the market strip on screen is SAMPLE data - quote nothing from it. If asked about the market, answer from MARKET READ below and say what it covers. ${never}`,
    `MARKET READ (Lyra's own read of the US session of ${sessionLabel(close.session)}, worked out by code from the closing prices of the names Lyra lists - it covers those names, not an index or the whole market; the same read Updates shows):`,
    ...close.figures.map((block) => `- ${block.title}: ${block.lines.join(' ')}`),
  ];
}

const signalLine = (s: SignalRow, first = '') =>
  `- ${s.symbol}: ${first}${scorePhrase(s.score, s.scoreDelta)}, RSI ${s.rsi.toFixed(1)} (${rsiBandWord(s.rsi).text}), MACD ${s.macdState}, vol ${formatVolumeRatio(s.volumeRatio)}, ${plainStatus(s.status)}`;

/** What a holding is worth, its gain and its weight, in the words both HOLDINGS and the line of a name asked about use. */
function holdingFigures(h: PortfolioHolding, cardOwnsBook: boolean): string {
  const weight = !cardOwnsBook && Number.isFinite(h.portfolioWeight) ? `, weight ${Math.round(h.portfolioWeight)}%` : '';
  const gain = hasCost(h) ? `${formatSignedPercent(h.unrealisedPnlPercent)}${splitCaveat(h)}` : NO_COST;
  return `${cardOwnsBook ? `P/L ${gain}` : `${formatCurrency(h.marketValue, currencyOf(h))} (${gain})`}${weight}`;
}

/** The day's move with its day, then the reasons its card shows, from the same function, so Ask and the card agree. */
function moveAndReasons(s: SignalRow, solo: boolean): string {
  const move = isKnown(s.priceChange1d) ? `Price ${formatSignedPercent(s.priceChange1d)} ${moveDayWords([s])}` : "Day's move not read";
  const reasons = isStrongSetup(s.status) ? watchReasons(s, solo).map(({ long }) => long) : [];
  return `${move}.${reasons.length ? ` One to watch because: ${reasons.join('; ')}.` : ''}`;
}

/**
 * The scan row of each name the question is about. TOP SIGNALS is only the eight highest, so any other scanned
 * name reached the model with no score at all, and it gave another figure about that name as its score.
 * A name the reader holds starts with their own figures: "How is my holding doing?" was answered from this line with
 * the score alone. `held` is their saved book, never the sample one; a book kept on the device has its own block.
 */
function askedNameLines(signals: SignalRow[], asked: string[], solo: boolean, held: PortfolioHolding[], cardOwnsBook: boolean, deviceNames: string[]): string[] {
  const rows = asked.flatMap((symbol) => signals.find((s) => s.symbol === symbol) ?? []);
  if (rows.length === 0) return [];
  const mine = new Map(onePerName(held).map((h) => [h.symbol, h]));
  return [
    "NAMES ASKED ABOUT, OR WHOSE PAGE IS OPEN (this score is the one on the name's own page and on the card under your answer; no other figure out of 100 is its score):",
    ...rows.map((s) => {
      const parts = buildScoreBreakdown(s.scoreBreakdown).filter((part) => part.value !== null);
      const holding = mine.get(s.symbol);
      return `${signalLine(s, holding ? `the reader holds it, ${holdingFigures(holding, cardOwnsBook)}, ` : '')}${isKnown(s.score) && parts.length ? `. Points: ${parts.map((part) => `${part.label} ${part.value} of ${part.max}`).join(', ')}` : ''}. ${moveAndReasons(s, solo)}`;
    }),
    ...(rows.some((s) => mine.has(s.symbol)) ? ['When asked how a holding is doing, say first how it has done since they bought it, from its line here, and then its score.'] : []),
    ...(rows.some((s) => deviceNames.includes(s.symbol)) ? ['When asked how a holding is doing, say first what SOLO DEVICE DATA gives on it, if it is listed under HOLDINGS there, and then its score.'] : []),
    "A name with reasons is one to watch: Home's Ones to watch list and its own page show those reasons, so give them when asked why it is there. Lyra does not know why a price moved: give the move, say so, and never say a dated item caused it.",
  ];
}

export function buildGrounding(
  data: DashboardData,
  now: Date,
  market?: MarketContextSnapshot,
  /** The reader's context card gives each holding's value and weight, so this block does not. */
  {
    cardOwnsBook = false,
    screen = null,
    soloMode = false,
    timeZone,
    closeSetups = null,
    fundMoves = [],
    fundStatus = 'read',
    ipoRead = null,
    calendarRead = null,
    economyRead = null,
    deviceNames = [],
    asked = [],
    signedOut = false,
    shortlist = true,
  }: {
    cardOwnsBook?: boolean;
    screen?: string | null;
    timeZone?: string;
    /** True on a deploy with no accounts backend: the same flag the header reads. */
    soloMode?: boolean;
    /** Solo only: the strong setups at the last close, the list Solo's Updates shows (solo-read.ts). */
    closeSetups?: CloseSetups | null;
    /** The stored listings, read the way /ipos reads them. Null or a sample says nothing: sample listings never reach the AI. */
    ipoRead?: IpoDataset | null;
    /** The stored calendar, read the way /calendar reads it. Null or the sample set says nothing: sample dates never reach the AI. */
    calendarRead?: CalendarDataset | null;
    /** The figures of the economy page Ask was opened from. Null there means they did not load, and Ask says so; no other page uses it. */
    economyRead?: EconomyRead | null;
    /** A no-account reader's own held and watched names, from the device book they sent with the question. */
    deviceNames?: string[];
    /** The scanned names the question is about (askedNames), each given with its own scan row. */
    asked?: string[];
    /** Accounts are on and nobody is signed in: what the reader holds or watches is not known, which is not the same as none. */
    signedOut?: boolean;
    /** False leaves the small-company shortlist out, for a question that has no use for it (shortlistNeeded). */
    shortlist?: boolean;
    /** Positions from stored SEC filings. Without them the grounding makes no claim about fund backing. */
    fundMoves?: StoredFundMove[];
    /** Whether those filings could be read: 'failed' and 'not-connected' mean fund backing is unknown, not absent. */
    fundStatus?: FundFilingsStatus;
  } = {},
): string {
  const sigBy = new Map(data.signals.map((s) => [s.symbol, s]));
  const lines: string[] = [];

  // MACRO first: the UI's own suggested questions ask about regime/VIX/sentiment, and
  // until this block existed the model had NO grounded macro fact to answer them with -
  // hallucination pressure on exactly the questions the product invites. The source tag
  // is part of the contract: when the snapshot is the bundled sample, the model must say
  // so rather than present demo numbers as today's market.
  // A sample market strip never reaches the model: with no figures it cannot quote them (row 561).
  if (market && market.source !== 'live') {
    // Solo holds its own read of the last session, worked out by code: a market question is answered
    // from that, or told plainly that Solo has none, never left to call Lyra's figures a placeholder.
    lines.push(...(soloMode ? soloMarketLines(closeSetups) : [SAMPLE_MACRO_LINE]));
  } else if (market) {
    const pct = (v: number | null) => (v === null ? null : `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`);
    const macroBits = [
      `regime ${market.regime.replace('_', ' ')}`,
      market.vixPrice !== null ? `VIX ${market.vixPrice.toFixed(1)}${pct(market.vixChangePct) ? ` (${pct(market.vixChangePct)})` : ''}` : null,
      market.fearGreedIndex !== null ? `Crypto Fear&Greed ${market.fearGreedIndex}${market.fearGreedLabel ? ` (${market.fearGreedLabel})` : ''}` : null,
      market.yield10y !== null ? `10Y ${market.yield10y.toFixed(2)}%` : null,
      market.sp500ChangePct !== null ? `S&P500 ${pct(market.sp500ChangePct)}` : null,
      market.nasdaqChangePct !== null ? `Nasdaq ${pct(market.nasdaqChangePct)}` : null,
    ].filter(Boolean);
    lines.push(`MACRO (live hourly snapshot): ${macroBits.join(', ')}.`);
  }
  // Where the data comes from, said from the same words the header uses, so the two cannot disagree.
  lines.push(dataSourceWords({ soloMode, generatedFrom: data.generatedFrom }).chatLine);
  lines.push(scanBasisLine(data.latestRun?.finishedAt, now, timeZone));
  const where = screenLine(screen, soloMode ? 'solo' : data.lookAround ? 'visitor' : 'account');
  if (where) lines.push(where);
  const economy = economyGrounding(screen, economyRead);
  if (economy) lines.push(economy);

  const unseen = !soloMode && (signedOut || Boolean(data.lookAround));
  if (data.portfolio.length > 0) {
    const book = totalsByCurrency(data.portfolio)
      .map((t) => `${cardOwnsBook ? '' : `book ${formatCurrency(t.value, t.currency)}, `}P/L ${Number.isFinite(t.pnl) ? formatCurrency(t.pnl, t.currency) : 'not known, no cost saved'}`)
      .join('; ');
    // A total that misses a split holding is not the book: say which name it leaves out.
    const splitOut = uniqueNames(data.portfolio.filter((h) => h.splitNote && !isPriced(h)));
    const leftOut = splitOut.length ? `Not in this total, because it may not account for a share split: ${splitOut.join(', ')}` : '';
    lines.push(`HOLDINGS (${[book, leftOut].filter(Boolean).join('. ')}):`);
    const noCost = gainNotes(data.portfolio);
    if (noCost) lines.push(`${noCost} Say so when you state a gain.`);
    for (const h of onePerName(data.portfolio).slice(0, 12)) {
      const sig = sigBy.get(h.symbol);
      const unscanned = h.scanned === false ? ', not scanned (price only)' : '';
      lines.push(`- ${h.symbol}: ${holdingFigures(h, cardOwnsBook)}${unscanned}${sig ? `, ${scorePhrase(sig.score, sig.scoreDelta)}, ${plainStatus(sig.status)}` : ''}`);
    }
  } else {
    lines.push(unseen ? 'HOLDINGS: not known, because this reader is not signed in and Lyra cannot see an account (never say they hold nothing).' : 'HOLDINGS: none added.');
  }

  if (data.watchlist.length === 0 && unseen) {
    lines.push(`${WATCHLIST_UNSEEN}, because this reader is not signed in and Lyra cannot see one (the names in TOP SIGNALS are the scan's: never call one a watchlist entry).`);
  } else if (data.watchlist.length === 0) {
    lines.push("WATCHLIST: none added. The names in TOP SIGNALS are the scan's, not the reader's watchlist: never call one a watchlist entry.");
  } else {
    lines.push('WATCHLIST:');
    for (const w of data.watchlist.slice(0, 12)) {
      // No distance for a score-only rule or a level that could not be checked.
      const distance = Number.isFinite(w.distanceToTarget) ? `, ${Math.abs(w.distanceToTarget).toFixed(1)}% from target` : '';
      lines.push(`- ${w.symbol}: ${scorePhrase(w.signalScore, w.scoreDelta)}, ${w.triggerState}${distance}`);
    }
  }

  const topSignals = [...data.signals].sort(byScoreDesc).slice(0, 8);
  // What Lyra wants, from the same constants the scorecard uses, so the answer to "what RSI do you want?" and the
  // page under it cannot disagree. Each RSI below is printed to one decimal with whether it is inside the band.
  lines.push(
    `SCORING BANDS: the score rewards an RSI between ${RSI_BAND.low} and ${RSI_BAND.high} (the reset band), a MACD histogram that is still negative but improving, a price within ${NEAR_LOW_PCT}% of its 60-bar low, and a volume ratio of at least ${VOLUME_CONFIRMS}. State these as what Lyra looks for, never as a prediction.`,
  );
  lines.push('TOP SIGNALS:');
  for (const s of topSignals) {
    lines.push(signalLine(s));
  }
  lines.push(...askedNameLines(data.signals, asked, soloMode, data.mode === 'supabase' && !soloMode ? data.portfolio : [], cardOwnsBook, deviceNames));

  // Every name the engine calls a strong setup - the same list and count the Updates page shows. The
  // prime list below is a stricter subset; "which names are strong" is answered from THIS list.
  // On Solo, Updates counts every listed name at the last close while these signals are the few
  // sample names repriced live, so the list comes from the close Updates shows (row 560).
  if (closeSetups) {
    const day = sessionLabel(closeSetups.session);
    lines.push(
      closeSetups.strong.length > 0
        ? `STRONG SETUPS (${closeSetups.strong.length}, every name the engine called a strong setup at the close of the US session of ${day} - the same list Updates shows): ${closeSetups.strong.map((s) => `${s.symbol} ${isKnown(s.score) ? `score ${scoreText(s.score)}` : 'no score yet'}`).join(', ')}`
        : `STRONG SETUPS: none on the scan right now. (None at the close of the US session of ${day}, the same as Updates.)`,
    );
  } else {
    const strong = strongSetups(data.signals, (s) => s.status).sort(byScoreDesc);
    lines.push(
      strong.length > 0
        ? `STRONG SETUPS (${strong.length}, every name the engine calls a strong setup - the same count Updates shows): ${strong.map((s) => `${s.symbol} ${isKnown(s.score) ? `score ${scoreText(s.score)}` : 'no score yet'}`).join(', ')}`
        : 'STRONG SETUPS: none on the scan right now.',
    );
  }

  // Every scanned name, so "is NVDA covered?" is answered from the list and never from what fell outside the top eight.
  const scannedSymbols = [...new Set([...data.signals.map((s) => s.symbol), ...(closeSetups?.covered ?? [])])].sort().slice(0, 200);
  if (scannedSymbols.length > 0) lines.push(`SCANNED SYMBOLS (${scannedSymbols.length}): ${scannedSymbols.join(', ')}. A name on this list IS on the scan; only a name missing from it is not covered.`);

  const prime = derivePrimeSetups(data.signals).prime;
  if (prime.length > 0) {
    lines.push('PRIME SETUPS (a stricter subset of the strong setups: strong + a score floor + momentum confirming now; not the full list of strong names):');
    for (const p of prime) lines.push(`- ${p.signal.symbol}: ${p.confirming}/4 confirming - ${p.reasons.join(', ') || 'structure forming'}`);
  }

  // Dated events come from the stored calendar first: the reader's names, then scanned names, then market-wide dates.
  const calendar = calendarGrounding(calendarRead, {
    now,
    zone: timeZone ?? null,
    // "Your names" only where they really are the reader's: a signed-in book, or the device book they sent.
    // Anywhere else data.portfolio is the sample book, and a sample stock is never called the reader's.
    names: [...(data.mode === 'supabase' ? [...data.portfolio.map((h) => h.symbol), ...data.watchlist.map((w) => w.symbol)] : []), ...deviceNames],
    scanned: data.signals.map((s) => s.symbol),
  });
  if (calendar) lines.push(calendar);
  // The catalyst list is kept by hand: its date and age go with it, and an empty list never reads as "nothing is coming".
  lines.push(...catalystListLines(now));

  // Deterministic-first grounding upgrade: join the curated editorial content layer onto the
  // user's own symbols so the AI sees thesis / bottleneck / falsifier / IPO context, not just price.
  const symbols = [
    ...data.portfolio.slice(0, 12).map((h) => h.symbol),
    ...data.watchlist.slice(0, 12).map((w) => w.symbol),
  ];
  const thematic = buildThematicContext(symbols);
  if (thematic) lines.push(thematic);
  const listings = ipoGrounding(ipoRead);
  if (listings) lines.push(listings);

  // Flagship signals are first-class to the AI: the same lifecycle + backing + value-chain the
  // /small-caps surface shows, grounded off the live scanner scores, plus the cross-signal
  // convergence intelligence (where multiple independent signals line up right now).
  const momentumBySymbol = knownScores(data.signals);
  const emergence = shortlist ? buildEmergenceGrounding(momentumBySymbol, fundMoves, fundStatus) : '';
  if (emergence) lines.push(emergence);
  const convergence = buildConvergenceGrounding(momentumBySymbol, now.getTime(), fundMoves, fundStatus);
  if (convergence) lines.push(convergence);

  return lines.join('\n');
}
