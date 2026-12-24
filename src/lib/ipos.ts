/**
 * IPO intelligence - types + deterministic demo data + helpers.
 *
 * SINGLE-OPERATOR, research software (NOT financial advice). All figures are
 * illustrative demo data. `modelEstimate` is a DETERMINISTIC research scenario
 * (bear/base/bull), never a forecast presented as fact and never a recommendation.
 *
 * Live data: the nightly events worker (workers/events_worker) fills the Supabase
 * `ipos` table from Finnhub when FINNHUB_API_KEY is set; the server-side read with
 * demo fallback lives in src/lib/ipos-live.ts (this module stays client-safe).
 *
 * AI-native content: the editorial seed records live in content/ipos.jsonl (one per
 * line, easy for an agent or human to edit) and are compiled to the imported JSON by
 * scripts/build-content.mjs (runs via predev / prebuild). Edit the JSONL, not this
 * file. `modelEstimate` is NOT stored in the JSONL - it is derived deterministically
 * here by buildEstimate() from each seed.
 */
import iposData from '@/lib/generated/ipos.json';
import { todayHere } from '@/lib/today-here';
import { localDayIso, writtenDay } from '@/lib/local-day';
import { formatNumber, formatPercent, formatSignedPercent } from '@/lib/format';

export type IpoCategory =
  | 'mega_cap_platform'
  | 'ai_infrastructure'
  | 'semiconductor'
  | 'software'
  | 'cloud_data'
  | 'cybersecurity'
  | 'consumer_internet'
  | 'fintech_tech'
  /** Live rows the nightly sync could not classify (Finnhub carries no sector) -
   *  rendered honestly as 'Not categorised', never defaulted to Software (2026-08-14). */
  | 'uncategorised';

/** 'unconfirmed': its date has passed and the provider never said it priced or listed, so Lyra cannot call it listed. */
export type IpoStatus = 'upcoming' | 'priced' | 'recent' | 'unconfirmed';

export interface IpoKeyPerson {
  name: string;
  role: string;
}

export interface IpoModelEstimate {
  bearPrice: number;
  basePrice: number;
  bullPrice: number;
  horizonMonths: number;
  confidence: 'low' | 'medium' | 'high';
  /** Plain-English, deterministic rationale referencing the actual figures. Research only. */
  rationale: string[];
}

export interface IpoCompany {
  symbol: string;
  companyName: string;
  ipoDate: string; // ISO date
  exchange: string;
  category: IpoCategory;
  status: IpoStatus;
  offerPrice: number;
  /** Top of the offer range when the IPO is priced as a range; undefined for a single price. */
  offerPriceHigh?: number;
  sharesOfferedM: number; // millions of shares
  proceedsUsdM: number; // capital raised, $M
  valuationUsdM: number; // implied market cap, $M
  firstDayClosePct?: number;
  currentPrice?: number;
  returnSinceIpoPct?: number;
  revenueTtmUsdM?: number;
  revenueGrowthPct?: number;
  grossMarginPct?: number;
  netIncomeUsdM?: number;
  /** null when nobody has measured it: not the same as "not profitable". */
  profitable: boolean | null;
  employees?: number;
  products: string[];
  notableProjects: string[];
  keyPeople: IpoKeyPerson[];
  description: string;
  domain: string;
  /** Absent when no reference price exists (live rows with missing offer price) -
   *  the model cannot seed a scenario from nothing (2026-08-14 audit). */
  modelEstimate?: IpoModelEstimate;
  /** Where the stored row was read from and when (migration 095); absent on seed and older rows. */
  source?: { name: string; url: string | null; readAt: string | null };
}

/** A seed record. A sample record may carry `dayOffset`: its date is that many days from today, so it never goes stale. */
export type IpoSeed = Omit<IpoCompany, 'modelEstimate'> & { dayOffset?: number };

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Deterministic research scenario. NOT a forecast or recommendation.
 * Derives a bear/base/bull range from the reference price, nudged by revenue
 * growth and profitability. Pure function - same input always yields same output.
 */
/** A figure in US$ millions written the way the revenue line is: $3.3B from a thousand up, $850M below, a minus sign for a loss. */
export function usdMillionsWords(usdM: number): string {
  if (!Number.isFinite(usdM)) return '-';
  const n = Math.abs(usdM);
  const whole = Math.round(n);
  // Round first, then pick the unit: 999.6 is $1.0B, not "$1000M"; and -0.4 is $0M, not "-$0M".
  if (whole >= 1000) return `${usdM < 0 ? '-' : ''}$${(n / 1000).toFixed(1)}B`;
  return `${usdM < 0 && whole > 0 ? '-' : ''}$${whole}M`;
}

/** True when at least one real figure (revenue, its growth, or whether it is profitable) is known to base a scenario on. */
export function hasFiguresForScenario(s: Pick<IpoSeed, 'revenueTtmUsdM' | 'revenueGrowthPct' | 'profitable'>): boolean {
  return (Number.isFinite(s.revenueTtmUsdM ?? Number.NaN) && (s.revenueTtmUsdM ?? 0) > 0) || Number.isFinite(s.revenueGrowthPct ?? Number.NaN) || typeof s.profitable === 'boolean';
}

/** Why a listing has no scenario: no price to start from, or no figures to base cases on. */
export function noScenarioWords(ipo: Pick<IpoSeed, 'currentPrice' | 'offerPrice' | 'revenueTtmUsdM' | 'revenueGrowthPct' | 'profitable'>): string {
  const ref = ipo.currentPrice ?? ipo.offerPrice;
  if (!Number.isFinite(ref) || ref <= 0) return 'This listing has no tracked reference price yet, so no bear, base or bull range is modelled.';
  return hasFiguresForScenario(ipo)
    ? 'No bear, base or bull range is modelled.'
    : 'Lyra has no revenue, growth or profit figures for this listing, so it has nothing to base bear, base or bull cases on.';
}

/** Said beside the three prices: what they are, in one sentence. */
export const SCENARIO_BAND_WORDS = [
  'A fixed band around the offer price, moved a little by growth and profit.',
  'Not a forecast.',
].join(' ');

function buildEstimate(s: IpoSeed): IpoModelEstimate | undefined {
  const ref = s.currentPrice ?? s.offerPrice;
  // No reference price -> no scenario: seeding from 0/NaN produced a $0.00 bear/base/
  // bull range presented as research (2026-08-14 audit).
  if (!Number.isFinite(ref) || ref <= 0) return undefined;
  // The range is a fixed band around the reference price (bear about -22%, bull about +25%, moved a little by growth and
  // profit). With no revenue, growth or profit known there is nothing to move it, so the "cases" would only be the offer price
  // with the same percentages on it: a blank-cheque company with every figure n/a got $7.80 / $10.00 / $12.50 that way. No cases then.
  if (!hasFiguresForScenario(s)) return undefined;
  const growthPct = s.revenueGrowthPct ?? 0;
  const g = Math.max(-0.3, Math.min(0.6, growthPct / 100));
  // Profit unknown (null) is no adjustment and no sentence: only a measured true or false moves the range.
  const profBonus = s.profitable === true ? 0.05 : 0;

  const basePrice = round2(ref * (1 + g * 0.5));
  const bullPrice = round2(ref * (1 + g * 0.5 + 0.25 + profBonus));
  const bearPrice = round2(ref * (1 - 0.22 + (s.profitable === true ? 0.04 : s.profitable === false ? -0.03 : 0)));

  let confidence: IpoModelEstimate['confidence'] = 'low';
  if (s.revenueTtmUsdM && s.profitable === true && Math.abs(growthPct) < 60) {
    confidence = 'medium';
  }
  if (s.revenueTtmUsdM && s.profitable === true && growthPct > 0 && growthPct < 35 && s.status !== 'upcoming') {
    confidence = 'high';
  }

  const rationale = [
    `Reference ${ref.toFixed(2)} with TTM revenue ${s.revenueTtmUsdM ? `$${s.revenueTtmUsdM}M` : 'not disclosed'}` +
      `${s.revenueGrowthPct !== undefined ? ` growing ${s.revenueGrowthPct}% YoY` : ''}.`,
    ...(s.profitable === true
      ? ['Profitable on a TTM basis, which narrows the modelled downside.']
      : s.profitable === false
        ? ['Not yet profitable, so the model widens the bear case.']
        : []),
    `${Number.isFinite(s.valuationUsdM) && s.valuationUsdM > 0 ? `Implied valuation at IPO ≈ $${(s.valuationUsdM / 1000).toFixed(1)}B` : 'Implied IPO valuation not tracked'}; ${s.employees ? `${s.employees.toLocaleString()} staff.` : 'headcount undisclosed.'}`,
    'Bear/base/bull is a deterministic research range over ~12 months - not a forecast, target, or recommendation.',
  ];

  return { bearPrice, basePrice, bullPrice, horizonMonths: 12, confidence, rationale };
}

/** Seed -> full IpoCompany with the deterministic research scenario attached. */
/** "$14.00 - $16.00" for a range, "$15.00" for a single price: a range is never shown as its low end. */
export function offerPriceLabel(ipo: Pick<IpoCompany, 'offerPrice' | 'offerPriceHigh'>, money: (n: number) => string): string {
  return ipo.offerPriceHigh !== undefined && ipo.offerPriceHigh > ipo.offerPrice ? `${money(ipo.offerPrice)} - ${money(ipo.offerPriceHigh)}` : money(ipo.offerPrice);
}

export function hydrateIpoSeed(seed: IpoSeed): IpoCompany {
  return { ...seed, modelEstimate: buildEstimate(seed) };
}

/**
 * Status derived from the calendar, not the (possibly stale) stored field: an IPO
 * whose date has passed can no longer be "upcoming", but a date passing is not proof it listed:
 * it becomes "unconfirmed" (the page says "Expected <date>, not confirmed"). Only the provider
 * saying so (stored "recent") is a listing. Stored "priced"/"recent" pass through.
 * Pure so both the static seed and the live table get the same treatment.
 */
export function effectiveIpoStatus(ipo: Pick<IpoCompany, 'status' | 'ipoDate'>, now: Date): IpoStatus {
  if (ipo.status === 'upcoming' && ipo.ipoDate < todayHere(now)) return 'unconfirmed';
  return ipo.status;
}

/** The word a reader sees for a status. 'unconfirmed' is stored as such and shown as "Not confirmed". */
export function ipoStatusLabel(status: IpoStatus): string {
  return status === 'unconfirmed' ? 'Not confirmed' : status;
}

/** Apply effectiveIpoStatus across a set so tiles, filters and rows all agree. */
export function withEffectiveStatus(ipos: IpoCompany[], now: Date): IpoCompany[] {
  return ipos.map((i) => {
    const status = effectiveIpoStatus(i, now);
    return status === i.status ? i : { ...i, status };
  });
}

/**
 * Date ordering a human means by "sorted by date": future IPOs first (soonest at the
 * top - the ones you can still act on), then past IPOs newest-first. A plain
 * descending string sort buried the next listing under the farthest-future one.
 */
export function compareIpoDates(a: Pick<IpoCompany, 'ipoDate'>, b: Pick<IpoCompany, 'ipoDate'>, now: Date, zone?: string): number {
  const today = todayHere(now, zone);
  const aFuture = a.ipoDate >= today;
  const bFuture = b.ipoDate >= today;
  if (aFuture !== bFuture) return aFuture ? -1 : 1;
  return aFuture ? a.ipoDate.localeCompare(b.ipoDate) : b.ipoDate.localeCompare(a.ipoDate);
}

// Editorial seed records now live in content/ipos.jsonl (one record per line) and are
// compiled to src/lib/generated/ipos.json by scripts/build-content.mjs. Edit the JSONL,
// not this file. Each line is an IpoSeed (every IpoCompany field except modelEstimate,
// which buildEstimate() derives below).
const IPO_SEEDS: IpoSeed[] = iposData as IpoSeed[];

function shiftDay(iso: string, days: number): string {
  const at = new Date(`${iso}T12:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}

// The sample dates are worked out from today, once a day, so a long-running server never shows a stale calendar.
let sampleDay = '';
let sampleSet: IpoCompany[] = [];
function sampleIpos(): IpoCompany[] {
  const today = todayHere(new Date());
  if (today === sampleDay) return sampleSet;
  sampleDay = today;
  sampleSet = IPO_SEEDS.map(({ dayOffset, ...seed }) => {
    const dated = dayOffset === undefined ? seed : { ...seed, ipoDate: shiftDay(today, dayOffset) };
    return { ...dated, modelEstimate: buildEstimate(dated) };
  }).sort((a, b) => b.valuationUsdM - a.valuationUsdM);
  return sampleSet;
}

/** All IPOs, ranked by implied valuation (the "highest" first). */
export function getIpos(): IpoCompany[] {
  return sampleIpos();
}

/** Top N IPOs by valuation. Defaults to the 50 highest. */
export function topIposByValuation(n = 50): IpoCompany[] {
  return sampleIpos().slice(0, n);
}

/** Upcoming IPOs only, soonest first. */
export function upcomingIpos(): IpoCompany[] {
  return sampleIpos().filter((i) => i.status === 'upcoming').sort((a, b) => a.ipoDate.localeCompare(b.ipoDate));
}

/** Lookup a single IPO by ticker symbol. */
export function getIpoBySymbol(symbol: string): IpoCompany | undefined {
  return sampleIpos().find((i) => i.symbol.toLowerCase() === symbol.toLowerCase());
}

/**
 * A blank-cheque (SPAC) unit: a shell that raised money to buy a company later. Its listing carries no
 * revenue, profit or valuation, so it is marked as such and listed after the real companies (row 637).
 */
export function isSpacUnit(ipo: Pick<IpoCompany, 'symbol' | 'companyName' | 'category' | 'valuationUsdM' | 'proceedsUsdM'>): boolean {
  // US filings spell it "blank check"; a name may use either.
  if (/\bacquisition\b|blank (check|cheque)|\bspac\b/i.test(ipo.companyName)) return true;
  return /^[A-Z]{3,4}U$/.test(ipo.symbol) && ipo.category === 'uncategorised' && !Number.isFinite(ipo.valuationUsdM) && !Number.isFinite(ipo.proceedsUsdM);
}

export function ipoCategoryLabel(category: IpoCategory): string {
  const labels: Record<IpoCategory, string> = {
    mega_cap_platform: 'Mega-cap Platform',
    ai_infrastructure: 'AI Infrastructure',
    semiconductor: 'Semiconductor',
    software: 'Software',
    cloud_data: 'Cloud & Data',
    cybersecurity: 'Cybersecurity',
    consumer_internet: 'Consumer Internet',
    fintech_tech: 'Fintech',
    uncategorised: 'Not categorised',
  };
  return labels[category];
}

export function ipoStatusClass(status: IpoStatus): string {
  const classes: Record<IpoStatus, string> = {
    upcoming: 'border-[#3b5bdb] bg-[#0d1530] text-[#8aa2ff]',
    priced: 'border-[#9a6a1f] bg-[#2a1f0f] text-[#f3a33a]',
    recent: 'border-[#1d7f55] bg-[#0d251b] text-[#43d18b]',
    unconfirmed: 'border-line-strong bg-panel text-ink-3',
  };
  return classes[status];
}

// Set both precision bounds so Node and browsers agree on whole amounts.
const LISTING_AMOUNT = new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', notation: 'compact', minimumFractionDigits: 0, maximumFractionDigits: 1,
});

/** A raise or a value as the opened listing writes it: "US$1.2B", "US$75M". */
export function listingAmount(usdM: number): string {
  return `US${LISTING_AMOUNT.format(usdM * 1_000_000)}`;
}

/** A share price as the opened listing writes it: "US$33" when whole, "US$46.53" otherwise. */
export function listingPrice(n: number): string {
  const cents = Number.isInteger(n) ? 0 : 2;
  return `US${n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: cents, maximumFractionDigits: cents })}`;
}

/** A company's name with the legal words and the punctuation off, so "Zed Corp." and "Zed" compare as one company. */
export function companyNameKey(name: string): string {
  return name.toLowerCase().replace(/\b(inc|corp|corporation|ltd|limited|plc|co|holdings|class [a-z])\b\.?/g, '').replace(/[^a-z0-9]/g, '');
}

/** What the company does, only when the stored words say more than its name: the calendar's own rows store the name alone. */
export function aboutWords(ipo: Pick<IpoSeed, 'description' | 'companyName'>): string | null {
  const said = ipo.description.trim();
  const words = companyNameKey(said);
  return words && !companyNameKey(ipo.companyName).includes(words) ? said : null;
}

/** The calendar and the day it was read, as the list writes it: "Finnhub IPO calendar, read 13 Dec". The year shows only when it is not this year. */
export function calendarReadWords(readAt: string | null | undefined, zone: string, now: Date = new Date()): string {
  const at = readAt ? new Date(readAt) : null;
  if (!at || Number.isNaN(at.getTime())) return 'Finnhub IPO calendar';
  const day = localDayIso(at, zone);
  const written = day.slice(0, 4) === localDayIso(now, zone).slice(0, 4) ? writtenDay(day).replace(/ \d{4}$/, '') : writtenDay(day);
  return `Finnhub IPO calendar, read ${written}`;
}

/** The listing's day in words: "Listed 31 Jul 2026", "Expected 31 Jul 2999", "Expected 2 Jan 2020, not confirmed". */
export function listingDayWords(ipo: Pick<IpoCompany, 'ipoDate'>, status: IpoStatus): string {
  if (status === 'unconfirmed') return `Expected ${writtenDay(ipo.ipoDate)}, not confirmed`;
  return `${status === 'recent' ? 'Listed' : 'Expected'} ${writtenDay(ipo.ipoDate)}`;
}

/**
 * Profit only from the filing figures (row 637): a company nobody has measured is left out, never
 * called "Not yet".
 */
export function listingProfit(ipo: Pick<IpoCompany, 'profitable' | 'netIncomeUsdM'>): 'Profitable' | 'Not yet' | null {
  const known = ipo.profitable === true || Number.isFinite(ipo.netIncomeUsdM ?? Number.NaN);
  if (!known) return null;
  return ipo.profitable === true || (ipo.netIncomeUsdM ?? 0) > 0 ? 'Profitable' : 'Not yet';
}

/**
 * The rows of an opened listing, as explore-ipos.html draws them: only what Lyra holds, a missing
 * figure left out rather than shown as a dash. With the return figure above them, the offer and
 * current prices are in its lines, so they are left out here.
 */
export function listingRows(
  ipo: IpoCompany,
  { status, figure, lastClose }: { status: IpoStatus; figure: boolean; lastClose?: [string, string] },
): [string, string][] {
  const known = (n: number | undefined): n is number => typeof n === 'number' && Number.isFinite(n);
  const rows: [string, string][] = [];
  if (known(ipo.proceedsUsdM)) rows.push(['Raised', listingAmount(ipo.proceedsUsdM)]);
  if (known(ipo.valuationUsdM)) rows.push([status === 'recent' ? 'Value at listing' : 'Expected value', listingAmount(ipo.valuationUsdM)]);
  if (!figure && known(ipo.offerPrice)) rows.push(['Offer price', offerPriceLabel(ipo, listingPrice)]);
  if (known(ipo.currentPrice)) {
    if (!figure) rows.push(['Current price', listingPrice(ipo.currentPrice)]);
  } else if (lastClose) rows.push(lastClose);
  if (known(ipo.sharesOfferedM) && ipo.sharesOfferedM > 0) rows.push(['Shares offered', `${formatNumber(ipo.sharesOfferedM, 1)}M`]);
  if (known(ipo.firstDayClosePct)) rows.push(['First-day close', formatSignedPercent(ipo.firstDayClosePct)]);
  if (known(ipo.revenueGrowthPct)) rows.push(['Revenue growth', `${formatPercent(ipo.revenueGrowthPct, Number.isInteger(ipo.revenueGrowthPct) ? 0 : 1)} a year`]);
  const profit = listingProfit(ipo);
  if (profit) rows.push(['Profit', profit]);
  if (ipo.exchange && ipo.exchange !== '-') rows.push(['Exchange', ipo.exchange]);
  return rows;
}

/** The company's own figures for the last 12 months, the ones Lyra holds only. */
export function listingFinancials(ipo: IpoCompany): [string, string][] {
  const known = (n: number | undefined): n is number => typeof n === 'number' && Number.isFinite(n);
  const rows: [string, string][] = [];
  if (known(ipo.revenueTtmUsdM) && ipo.revenueTtmUsdM > 0) rows.push(['Revenue', listingAmount(ipo.revenueTtmUsdM)]);
  if (known(ipo.revenueGrowthPct)) rows.push(['Revenue growth', formatSignedPercent(ipo.revenueGrowthPct)]);
  if (known(ipo.grossMarginPct)) rows.push(['Gross margin', formatPercent(ipo.grossMarginPct)]);
  if (known(ipo.netIncomeUsdM)) rows.push(['Net income', usdMillionsWords(ipo.netIncomeUsdM)]);
  if (known(ipo.employees) && ipo.employees > 0) rows.push(['Employees', formatNumber(ipo.employees, 0)]);
  return rows;
}
