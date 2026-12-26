/**
 * World Radar - the thematic intelligence layer on top of the deterministic scanner.
 *
 * Lyra's expansion thesis: do not just scan stocks - scan the real-world causal chain
 * behind future returns (themes -> physical bottlenecks -> supply-chain nodes ->
 * companies -> evidence). The deterministic engine owns every score here; AI only ever
 * explains. Research software, not financial advice - no output is a buy/sell call.
 *
 * AI-native content: all editorial records live in content/*.jsonl (themes,
 * supply-chain-nodes, theme-companies, capital-events, investors), compiled to the
 * imported JSON by scripts/build-content.mjs. Edit the JSONL, not this file.
 */
import themesData from '@/lib/generated/themes.json';
import nodesData from '@/lib/generated/supply-chain-nodes.json';
import companiesData from '@/lib/generated/theme-companies.json';
import eventsData from '@/lib/generated/capital-events.json';
import investorsData from '@/lib/generated/investors.json';
import { writtenDay } from '@/lib/local-day';

/* ------------------------------------------------------------------ types */

export type ThemeMaturity = 'early' | 'emerging' | 'accelerating' | 'crowded' | 'bubble-risk' | 'cooling';

export interface Theme {
  slug: string;
  name: string;
  emoji: string;
  /** One-sentence thesis. */
  thesis: string;
  /** Long-form research thesis (a paragraph). */
  thesisLong: string;
  /** e.g. "2025-2032". */
  horizon: string;
  maturity: ThemeMaturity;
  /** 0-100 conviction that the thesis is real. */
  confidence: number;
  momentum: number;
  capitalFlow: number;
  policySupport: number;
  smallCapOpportunity: number;
  crowdingRisk: number;
  newsVelocity: number;
  /** Top physical/economic bottlenecks, plain names. */
  bottlenecks: string[];
  whyNow: string;
  /** What would prove this thesis wrong. */
  falsifier: string;
  risks: string[];
  etfs?: string[];
  /** Outside places to research the theme (content/themes.jsonl). Links only: the app reads nothing from them. */
  research?: ThemeResearchPlace[];
}

/** One outside place to research a theme: who publishes it, what it is, and how far it goes. */
export interface ThemeResearchPlace {
  name: string;
  url: string;
  /** One line on what it is. */
  what: string;
  /** One line on how to read it: what it does not show. */
  limit: string;
}

export interface SupplyChainNode {
  /** Stable id, e.g. "agi-power-generation". */
  id: string;
  /** Parent theme slug. */
  theme: string;
  /** Ordering: 1 = demand end, higher = deeper into physical inputs. */
  layer: number;
  name: string;
  description: string;
  whyItMatters: string;
  scarcity: number;
  bottleneck: number;
  pricingPower: number;
  /** Commodity names this node consumes (matches content/commodities.jsonl where possible). */
  commodities: string[];
  risks: string[];
}

export type SizeBucket = 'mega' | 'large' | 'mid' | 'small' | 'micro';
export type ExposureType = 'direct' | 'supplier' | 'second-order';

export interface ThemeCompany {
  symbol: string;
  name: string;
  /** Primary theme slug. */
  theme: string;
  /** Supply-chain node ids this company touches. */
  nodes: string[];
  sizeBucket: SizeBucket;
  exposure: ExposureType;
  whyItMatters: string;
  /** A few words on what the company does, taken from its own research text (the row's second line). Absent: the row falls back to the supply-chain link it sits on first. */
  whatItDoes?: string;
  /** 0-100: real contracts / revenue / capacity / government support on record. */
  evidence: number;
  evidenceSummary: string;
  financialQuality: number;
  liquidity: number;
  /** 0-100, higher = the trade is more crowded/obvious. */
  crowding: number;
  hypeRisk: number;
  dilutionRisk: number;
  risks: string[];
}

export interface CapitalEvent {
  id: string;
  /** ISO date. */
  date: string;
  /** 'capex' | 'contract' | 'grant' | 'ppa' | 'offtake' | 'ma' | 'investment' | 'expansion'. */
  type: string;
  /** Who is committing the capital (company or government body). */
  actor: string;
  beneficiary?: string;
  /** Beneficiary's ticker if public. */
  symbol?: string;
  theme: string;
  node?: string;
  /** USD millions, when disclosed. */
  amountUsdM?: number;
  geography?: string;
  summary: string;
  sourceName: string;
  relevance: number;
  smallCapRelevance: number;
}

/** `listed` is a position from a filing with no earlier filing read to compare against: no change is claimed. */
/** 'sold_options': no shares left in the filing, but options on the same issuer are still reported. */
export type InvestorAction = 'new' | 'increase' | 'reduce' | 'exit' | 'sold_options' | 'hold' | 'listed';

export interface InvestorMove {
  /** Empty when the filing's security has no US ticker we could find: it is then shown by name only. */
  symbol: string;
  name: string;
  action: InvestorAction;
  /** For 'sold_options': what is still held, in words ("calls", "puts", "calls and puts"). */
  optionsHeld?: string;
  weightPct?: number;
  /** How far the share count moved since the filing before, in percent. Absent when there is nothing to compare, or when it could be a share split. */
  changePct?: number;
  /** Shares the filing reports, and the filing before it. Absent when the filing gives no count. */
  shares?: number;
  sharesBefore?: number;
  note?: string;
  /** Set when the ticker is the issuer's but the line is not its common share: what OpenFIGI calls it ("a bond or note", "Preferred"). */
  shareClass?: string;
}

export interface Investor {
  id: string;
  name: string;
  firm: string;
  /** How it invests, in a word or two: "Value". */
  style?: string;
  strategy: string;
  /** Theme slugs this manager is known for. */
  themes: string[];
  filingType: string;
  filingDate: string;
  periodEnd: string;
  moves: InvestorMove[];
  /** 'sec' = read from the manager's own 13F filing; 'hand-typed' = the editorial list in content/. */
  source?: 'sec' | 'hand-typed';
  /** The filing's own EDGAR index page, built from the stored CIK and accession number. Absent when either is not in the expected shape. */
  filingUrl?: string;
  /** Set when a quarter between this filing and the one its changes are compared with is not in our records. */
  comparedWithPeriod?: string;
  /** The period end of the stored filing this one's changes are compared with, when there is one. */
  previousPeriodEnd?: string;
  /** SEC CIK, used by the filings job to find the manager. */
  cik?: number;
  /** Option lines from the filing. Never part of any weight. */
  options?: InvestorOption[];
}

export interface InvestorOption {
  symbol: string;
  name: string;
  kind: 'put' | 'call';
  /** Notional value of the underlying as a share of the reported shares book, in percent. */
  pctOfSharesBook: number;
}

/* -------------------------------------------------------------- accessors */

export const THEMES: Theme[] = themesData as Theme[];
export const SUPPLY_CHAIN_NODES: SupplyChainNode[] = nodesData as SupplyChainNode[];
export const THEME_COMPANIES: ThemeCompany[] = companiesData as ThemeCompany[];
export const CAPITAL_EVENTS: CapitalEvent[] = eventsData as CapitalEvent[];
export const INVESTORS: Investor[] = investorsData as Investor[];

/**
 * Threshold tone for a company opportunity total (0-100) - one scale everywhere.
 * The radar cards used to hardcode green for every total while the dossier toned by
 * band, so 45 read strong on one surface and neutral on the next (2026-08-14 audit).
 */
export function scoreTone(total: number): string {
  if (total >= 70) return 'text-positive';
  if (total >= 55) return 'text-accent';
  return 'text-ink-2';
}

export function getThemes(): Theme[] {
  return THEMES;
}

/** The themes with the highest research score, the order World Radar opens in. More than one when they tie. */
export function leadingThemes(themes: Theme[] = THEMES): string[] {
  const top = Math.max(...themes.map((theme) => theme.confidence));
  return themes.filter((theme) => theme.confidence === top).map((theme) => theme.name.replace(/\s*&\s*/g, ' and '));
}

export function getTheme(slug: string): Theme | undefined {
  return THEMES.find((t) => t.slug === slug);
}

/** Nodes for a theme, sorted demand-end first (layer ascending). */
export function getNodesForTheme(slug: string): SupplyChainNode[] {
  return SUPPLY_CHAIN_NODES.filter((n) => n.theme === slug).sort((a, b) => a.layer - b.layer);
}

export function getNode(id: string): SupplyChainNode | undefined {
  return SUPPLY_CHAIN_NODES.find((n) => n.id === id);
}

export function getThemeCompanies(slug?: string): ThemeCompany[] {
  return slug ? THEME_COMPANIES.filter((c) => c.theme === slug) : THEME_COMPANIES;
}

export function getSmallCapCompanies(): ThemeCompany[] {
  return THEME_COMPANIES.filter((c) => c.sizeBucket === 'small' || c.sizeBucket === 'micro');
}

/** Capital events, newest first; optionally scoped to a theme. */
export function getCapitalEvents(theme?: string): CapitalEvent[] {
  const events = theme ? CAPITAL_EVENTS.filter((e) => e.theme === theme) : [...CAPITAL_EVENTS];
  return events.sort((a, b) => b.date.localeCompare(a.date));
}

export function getInvestors(): Investor[] {
  return INVESTORS;
}

export function getInvestorsForTheme(slug: string): Investor[] {
  return INVESTORS.filter((i) => i.themes.includes(slug));
}

/**
 * One position a tracked fund reported in a stored SEC filing. The only fund evidence a score, a reason or the
 * AI may use: the hand-typed list in content/investors is never one. It carries the quarter it is from.
 */
export interface StoredFundMove {
  fund: string;
  firm: string;
  symbol: string;
  action: InvestorAction;
  /** The quarter the filing covers (YYYY-MM-DD). */
  periodEnd: string;
  /** The quarter 'new' and 'increase' are measured against. Present only when that earlier filing is stored. */
  comparedWith?: string;
  filingDate: string;
  form: string;
}

const DAY_MS = 86_400_000;
const FILING_DEADLINE_DAYS = 45;

/**
 * The oldest quarter end whose filing still counts today: the latest quarter whose 13F deadline (45 days after the
 * quarter ends) has passed, or the quarter before it. A manager's older filing can still be shown with its date, but
 * it earns no points and backs no claim. Returns YYYY-MM-DD.
 */
export function oldestCountingPeriod(now: Date): string {
  const ends: string[] = [];
  for (let year = now.getUTCFullYear() - 2; year <= now.getUTCFullYear(); year++) {
    for (const md of ['03-31', '06-30', '09-30', '12-31']) ends.push(`${year}-${md}`);
  }
  const due = ends.filter((end) => Date.parse(`${end}T00:00:00Z`) + FILING_DEADLINE_DAYS * DAY_MS <= now.getTime());
  return due[due.length - 2] ?? due[0] ?? '0000-00-00';
}

/**
 * The positions of every manager whose newest filing was read from SEC and is recent enough to count (see
 * oldestCountingPeriod). A hand-typed manager gives none, and neither does a filing a year old.
 */
export function storedFundMoves(investors: Investor[], now: Date = new Date()): StoredFundMove[] {
  const out: StoredFundMove[] = [];
  const oldest = oldestCountingPeriod(now);
  for (const inv of investors) {
    if (inv.source !== 'sec' || inv.periodEnd < oldest) continue;
    // The earlier quarter is named only when that filing is stored. If it is stored and more than a quarter back, a
    // "new" or "increase" is not a change from the quarter before it, so it is reported as held. If it is not stored
    // the gap is unknown: the change stands as the filing's own, "since its previous filing", and is never guessed from dates.
    const gap = inv.previousPeriodEnd ? (Date.parse(inv.periodEnd) - Date.parse(inv.previousPeriodEnd)) / DAY_MS : null;
    const tooFarBack = gap !== null && (gap <= 0 || gap > 120);
    for (const move of inv.moves) {
      if (!move.symbol) continue;
      const change = move.action === 'new' || move.action === 'increase';
      out.push({
        fund: inv.name,
        firm: inv.firm,
        symbol: move.symbol.toUpperCase(),
        action: change && tooFarBack ? 'listed' : move.action,
        ...(change && gap !== null && !tooFarBack ? { comparedWith: inv.previousPeriodEnd } : {}),
        periodEnd: inv.periodEnd,
        filingDate: inv.filingDate,
        form: inv.filingType,
      });
    }
  }
  return out;
}

/** Whether the stored fund filings could be used: read, failed to read, or no database is connected. */
export type FundFilingsStatus = 'read' | 'failed' | 'not-connected';

/** The words for a status that is not 'read', so "no fund backing" is never confused with "could not look". Null when read. */
export function fundStatusWords(status: FundFilingsStatus): string | null {
  if (status === 'failed') return 'fund filings could not be read just now';
  if (status === 'not-connected') return 'fund filings are not connected here';
  return null;
}

const QUARTER_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "the quarter ended 30 Sep 2026", from a filing's period end. */
export function quarterEnded(periodEnd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(periodEnd);
  const month = m ? QUARTER_MONTHS[Number(m[2]) - 1] : undefined;
  return m && month ? `the quarter ended ${Number(m[3])} ${month} ${m[1]}` : 'a quarter we could not date';
}

/** Every disclosed move across tracked investors touching a symbol. */
export function getMovesForSymbol(symbol: string): { investor: Investor; move: InvestorMove }[] {
  const out: { investor: Investor; move: InvestorMove }[] = [];
  for (const investor of INVESTORS) {
    for (const move of investor.moves) {
      if (move.symbol === symbol) out.push({ investor, move });
    }
  }
  return out;
}

/* ---------------------------------------------------------------- scoring */

export type OpportunityState =
  | 'Deep research candidate'
  | 'Watchlist candidate'
  | 'Momentum confirmed'
  | 'High quality but crowded'
  | 'Early but unproven'
  | 'Interesting but risky'
  | 'Avoid - hype/dilution risk'
  | 'Monitor';

/** Research-only action labels. Never 'buy' or 'sell'. */
export type ResearchAction = 'Research' | 'Watch' | 'Monitor' | 'Review risk';

export interface OpportunityBreakdown {
  themeFit: number;
  bottleneck: number;
  evidence: number;
  /** A 0-100 number even when unmeasured (kept so sorts and charts do not break); read `momentumMeasured` before showing it. */
  momentum: number;
  /** False when the scanner does not cover the name: `momentum` is then a neutral 50 placeholder, shown as "not measured" and left out of `total`. */
  momentumMeasured: boolean;
  financialQuality: number;
  capitalFlow: number;
  liquidity: number;
  /** Combined crowding/hype/dilution drag, already applied to total. */
  riskPenalty: number;
  total: number;
  state: OpportunityState;
  action: ResearchAction;
}

export interface ScoredCompany extends ThemeCompany {
  score: OpportunityBreakdown;
}

const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v)));

const EXPOSURE_FIT: Record<ExposureType, number> = { direct: 90, supplier: 72, 'second-order': 52 };

/** The Lyra score that counts as momentum confirmed here. Under the app's strong line of 75, so its words never say strong. */
const CONFIRMED_SCORE = 70;

/**
 * Deterministic opportunity score. Rewards evidence and bottleneck exposure; penalises
 * hype, dilution and crowding. `momentum` joins the existing signal engine's 0-100 score
 * by symbol (neutral 50 when the scanner does not cover the name).
 */
export function scoreCompany(
  company: ThemeCompany,
  momentum: number | undefined,
  events: CapitalEvent[] = CAPITAL_EVENTS,
): OpportunityBreakdown {
  const theme = getTheme(company.theme);
  const nodes = company.nodes.map(getNode).filter((n): n is SupplyChainNode => Boolean(n));

  const themeFit = clamp(EXPOSURE_FIT[company.exposure] + Math.min(8, Math.max(0, nodes.length - 1) * 4));
  const bottleneck = clamp(nodes.length ? Math.max(...nodes.map((n) => n.bottleneck)) : 30);
  const momentumMeasured = typeof momentum === 'number' && Number.isFinite(momentum);
  const mom = clamp(momentumMeasured ? (momentum as number) : 50);

  const isBeneficiary = events.some((e) => e.symbol === company.symbol);
  const capitalFlow = clamp((theme?.capitalFlow ?? 50) + (isBeneficiary ? 12 : 0));

  const riskPenalty = clamp((company.crowding + company.hypeRisk + company.dilutionRisk) / 3) * 0.25;

  const positives =
    themeFit * 0.15 +
    bottleneck * 0.15 +
    company.evidence * 0.2 +
    (momentumMeasured ? mom * 0.1 : 0) +
    company.financialQuality * 0.15 +
    capitalFlow * 0.1 +
    company.liquidity * 0.05 +
    (theme?.confidence ?? 50) * 0.1;

  // No total is built from a placeholder: with momentum not measured its 10% weight is left out and the rest rescaled to 100%.
  const total = clamp((momentumMeasured ? positives : positives / 0.9) - riskPenalty);

  let state: OpportunityState;
  if (company.hypeRisk >= 70 || company.dilutionRisk >= 70) state = 'Avoid - hype/dilution risk';
  else if (company.evidence < 40 && company.hypeRisk >= 50) state = 'Interesting but risky';
  else if (company.evidence < 40) state = 'Early but unproven';
  else if (company.evidence >= 60 && company.crowding >= 70) state = 'High quality but crowded';
  else if (total >= 72) state = 'Deep research candidate';
  else if (momentumMeasured && mom >= CONFIRMED_SCORE && company.evidence >= 50) state = 'Momentum confirmed';
  else if (total >= 58) state = 'Watchlist candidate';
  else state = 'Monitor';

  const action: ResearchAction =
    state === 'Avoid - hype/dilution risk' || state === 'Interesting but risky'
      ? 'Review risk'
      : state === 'Deep research candidate'
        ? 'Research'
        : state === 'Watchlist candidate' || state === 'Momentum confirmed'
          ? 'Watch'
          : 'Monitor';

  return {
    themeFit,
    bottleneck,
    evidence: clamp(company.evidence),
    momentum: mom,
    momentumMeasured,
    financialQuality: clamp(company.financialQuality),
    capitalFlow,
    liquidity: clamp(company.liquidity),
    riskPenalty: Math.round(riskPenalty),
    total,
    state,
    action,
  };
}

/** Score and rank companies (optionally per theme), best opportunity first. */
export function scoreThemeCompanies(
  slug: string | undefined,
  momentumBySymbol: Record<string, number>,
): ScoredCompany[] {
  return getThemeCompanies(slug)
    .map((c) => ({ ...c, score: scoreCompany(c, momentumBySymbol[c.symbol]) }))
    .sort((a, b) => b.score.total - a.score.total);
}

/* ---------------------------------------------------- small-cap discovery */

export interface SmallCapBucket {
  bucket: string;
  blurb: string;
  items: ScoredCompany[];
}

/** Deterministic discovery buckets. A company lands in its first matching bucket. */
export function bucketSmallCaps(scored: ScoredCompany[]): SmallCapBucket[] {
  const defs: { bucket: string; blurb: string; match: (c: ScoredCompany) => boolean }[] = [
    {
      bucket: 'Dilution or hype risk',
      blurb: 'Narrative-heavy or balance-sheet-risky names.',
      match: (c) => c.hypeRisk >= 70 || c.dilutionRisk >= 70,
    },
    {
      bucket: 'Emerging opportunities',
      blurb: 'Real evidence + bottleneck exposure, before the trade is obvious.',
      match: (c) => c.score.total >= 62 && c.evidence >= 50,
    },
    {
      bucket: 'High theme fit, low awareness',
      blurb: 'Directly exposed to a theme but not yet a crowded trade.',
      match: (c) => c.score.themeFit >= 70 && c.crowding <= 40,
    },
    {
      bucket: 'Strong fundamentals, no momentum yet',
      blurb: 'Quality names the market has not re-rated.',
      match: (c) => c.financialQuality >= 60 && c.score.momentum < 55,
    },
    {
      bucket: 'Strong chart, weak fundamentals',
      blurb: 'Momentum without financial quality.',
      match: (c) => c.score.momentum >= 60 && c.financialQuality < 45,
    },
    {
      bucket: 'Crowded or light on evidence',
      blurb: 'Interesting exposure but crowded or still light on evidence.',
      match: () => true,
    },
  ];

  const used = new Set<string>();
  return defs
    .map((d) => {
      const items = scored.filter((c) => !used.has(c.symbol) && d.match(c));
      items.forEach((c) => used.add(c.symbol));
      return { bucket: d.bucket, blurb: d.blurb, items };
    })
    .filter((b) => b.items.length > 0);
}

/* ------------------------------------------------------------- ui helpers */

/** A capital event's kind in plain words, with the word that joins it to the company the money went to. */
const EVENT_WORDS: Record<string, [string, string?]> = {
  capex: ['capital spending'],
  contract: ['contract', 'with'],
  grant: ['grant', 'to'],
  ppa: ['power purchase agreement', 'with'],
  offtake: ['supply deal', 'with'],
  ma: ['acquisition', 'of'],
  investment: ['investment', 'in'],
  // A company raising money from others (a funding round or an IPO): the row reads "US$1B raised", never as if it invested it.
  raise: ['raised'],
  expansion: ['expansion'],
  partnership: ['partnership', 'with'],
  funding: ['funding', 'for'],
  'government-program': ['government programme', 'for'],
};

/**
 * What happened, in a few plain words, as a news row's title: "contract with Redwire". Who put the money
 * in is the row's second line, so a company spending on itself is not named twice. The amount, when the
 * event has one, goes before these words.
 */
/**
 * Crowding and News in words, as the opened theme draws them ("Low", "Rising"). The cut points are the
 * ones the company scoring already uses for crowding: 40 and under is low, 70 and over is crowded.
 */
export function crowdingWord(score: number): string {
  return score >= 70 ? 'High' : score <= 40 ? 'Low' : 'Medium';
}
export function newsWord(score: number): string {
  return score >= 70 ? 'Rising' : score <= 40 ? 'Quiet' : 'Steady';
}

export function capitalEventWords(event: CapitalEvent): string {
  const [word, joiner] = EVENT_WORDS[event.type] ?? [event.type.replace(/-/g, ' ')];
  const to = event.beneficiary && event.beneficiary !== event.actor ? event.beneficiary : undefined;
  return joiner && to ? `${word} ${joiner} ${to}` : word;
}

// Set both precision bounds so Node and browsers agree on whole amounts.
const CAPITAL_AMOUNT = new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', notation: 'compact', minimumFractionDigits: 0, maximumFractionDigits: 1,
});
/** An event's money as the theme list and an opened theme both write it: "US$350M", "US$1.2B". */
export function capitalAmount(amountUsdM: number | undefined): string | null {
  return typeof amountUsdM === 'number' ? `US${CAPITAL_AMOUNT.format(amountUsdM * 1_000_000)}` : null;
}

/** Where an event was read, with a date inside it written as a day ("press release (15 Jun 2026)"), not 2026-06-15. */
export function capitalEventSource(event: CapitalEvent): string {
  return event.sourceName.replace(/\b\d{4}-\d{2}-\d{2}\b/g, (iso) => writtenDay(iso));
}

/**
 * A theme's stage in the words explore-themes.html writes beside its companies ("Scaling · 14 companies"):
 * Early, Scaling, Mature. The research's own word stays on the theme (`maturity`), and is what Ask is told.
 * Bubble risk and cooling have no word in the render and no theme today, so they keep their own.
 */
const STAGE: Record<ThemeMaturity, string> = {
  early: 'Early',
  emerging: 'Early',
  accelerating: 'Scaling',
  crowded: 'Mature',
  'bubble-risk': 'Bubble risk',
  cooling: 'Cooling',
};

export function themeStage(maturity: ThemeMaturity): string {
  return STAGE[maturity];
}

/** The line under a theme's name, on the list and on its own page: its stage, then how many companies it holds. */
export function themeStageLine(maturity: ThemeMaturity, companies: number): string {
  return `${themeStage(maturity)} · ${companies} ${companies === 1 ? 'company' : 'companies'}`;
}

/** A company's size, in words. */
export const SIZE_WORDS: Record<SizeBucket, string> = {
  mega: 'Very large',
  large: 'Large',
  mid: 'Mid-sized',
  small: 'Small',
  micro: 'Very small',
};

/** How a company is tied to its theme, in words. */
export const EXPOSURE_WORDS: Record<ExposureType, string> = {
  direct: 'Works in it directly',
  supplier: 'Supplies the companies in it',
  'second-order': 'Gains from it indirectly',
};

/** What the research makes of a company, in words. Never a step for the reader to take. */
export const STATE_WORDS: Record<OpportunityState, string> = {
  'Deep research candidate': 'One of the stronger cases',
  'Watchlist candidate': 'A fair case so far',
  'Momentum confirmed': `Fair evidence, and a Lyra score of ${CONFIRMED_SCORE} or more`,
  'High quality but crowded': 'Strong evidence, but widely held',
  'Early but unproven': 'Early, with little evidence yet',
  'Interesting but risky': 'Little evidence, and a lot of hype',
  'Avoid - hype/dilution risk': 'High risk: a lot of hype, or many new shares',
  Monitor: 'Not a strong case yet',
};

/**
 * What a company's score is made of, each figure out of 100 under a name that says what it measures. A name the scan
 * does not cover carries a stand-in 50 for momentum, which is never shown: the words say why, the same words as its own page under Small companies.
 * `noScore` is the words for a name the scan covered and could not score (`noScoreReading`).
 */
export function scoreParts(score: OpportunityBreakdown, scanFailed = false, noScore?: string): { label: string; value: string }[] {
  return [
    { label: 'Fit with the theme', value: String(score.themeFit) },
    { label: 'How hard its part is to replace', value: String(score.bottleneck) },
    { label: 'Strength of the evidence', value: String(score.evidence) },
    { label: 'Momentum', value: score.momentumMeasured ? String(score.momentum) : scanFailed ? 'Data unavailable' : noScore ?? 'Not scanned yet' },
    { label: 'Financial strength', value: String(score.financialQuality) },
    { label: 'Money going into the theme', value: String(score.capitalFlow) },
    { label: 'Easy to buy and sell', value: String(score.liquidity) },
    ...(score.riskPenalty > 0 ? [{ label: 'Taken off for risk', value: `${score.riskPenalty} ${score.riskPenalty === 1 ? 'point' : 'points'}` }] : []),
  ];
}

/** Standing caveat for all fund-filing surfaces. Show it wherever 13F data renders. */
export const FILING_CAVEAT =
  '13F filings are delayed (up to 45 days after quarter end) and incomplete: they show long US-listed positions only - no shorts, no private holdings, and positions may have changed since. Research context, never copy-trading.';
