import { BACKING_CHECKS } from '@/lib/backing-checks';
import { LIFECYCLE_LABEL, REAL_BACKING_ONLY, buildLifecycleCandidates } from '@/lib/small-cap-lifecycle';
import { fundStatusWords, quarterEnded, type FundFilingsStatus, type StoredFundMove } from '@/lib/world-radar';
import { buildSignalIntelligence, topConvergence } from '@/lib/signal-intelligence';
import { companyChainPosition, traceThemeChain } from '@/lib/value-chain';
import { crowdingWord, getNode, getTheme, getThemes, scoreThemeCompanies, type ScoredCompany, type SupplyChainNode } from '@/lib/world-radar';
import { dayLabel } from '@/lib/local-day';
import type { MomentumRow } from '@/lib/daily-scores';
import type { ScannerRun } from '@/types/scanner';
import { noScoreFrom, noScoreReading, type NoScore } from '@/lib/no-score';
import { knownScores } from '@/lib/score-words';

/**
 * What the Small Caps screens show (mockups/explore-small-caps.html): one ranked list of the small and
 * micro companies in the written research, by theme, and one opened name. The opportunity engine in
 * world-radar decides every score and part; this file only picks them out and words them.
 */

export type SmallCapRow = {
  symbol: string;
  name: string;
  theme: string;
  score: number;
  /** What it does in its theme, after the company on its row: the same words its opened name uses. */
  sub: string;
  /** Two or more independent kinds of signal land on this name (the Signal intelligence rule). */
  several: boolean;
};

export type SmallCapTheme = { slug: string; label: string };

export type SmallCapsView = {
  rows: SmallCapRow[];
  themes: SmallCapTheme[];
  /** The scan behind the price part of these scores. Absent when no score has one. */
  scan?: string;
};

/** One line of the opened name: a name, at most one muted line under it, and a value. */
export type SmallCapLine = { name: string; second?: string; value?: string };

/** An outside page behind the evidence: whose it is, its address and the day it was checked. */
export type SmallCapSource = { name: string; href: string; checkedOn: string };

/** One part of the research score: what it reads, in words, and how full its bar is. No share is a part not measured. */
export type SmallCapPart = { name: string; reading: string; share: number | null };

export type SmallCapDetail = {
  symbol: string;
  name: string;
  /** The muted line under the heading: the company and the step it sits at. */
  sub: string;
  themeSlug: string;
  score: number;
  parts: SmallCapPart[];
  why: string;
  evidence: SmallCapLine[];
  sources: SmallCapSource[];
  /** Set when the last scan covered it and could not score it. */
  noScore?: NoScore;
};

const SIZES = new Set(['small', 'micro']);

/** Chip words for each theme. A theme added later falls back to its own name in sentence case. */
const CHIP_WORDS: Record<string, string> = {
  'agi-infrastructure': 'AGI infrastructure',
  'space-economy': 'Space',
  'power-grid': 'Power grid',
  'nuclear-uranium': 'Nuclear',
  semiconductors: 'Semiconductors',
  'critical-minerals': 'Critical minerals',
  'defence-drones': 'Defence',
  'robotics-automation': 'Robotics',
  cybersecurity: 'Cybersecurity',
  'quantum-computing': 'Quantum',
  'fusion-energy': 'Fusion',
};

/** "Nuclear & Uranium" -> "Nuclear and uranium"; a word in capitals (AGI) keeps them. */
export function plainThemeName(name: string): string {
  return name
    .replace(/\s*&\s*/g, ' and ')
    .split(' ')
    .map((word, i) => (i === 0 || word === word.toUpperCase() ? word : word.toLowerCase()))
    .join(' ');
}

export function themeChipLabel(slug: string, name: string): string {
  return CHIP_WORDS[slug] ?? plainThemeName(name);
}

/** Scan scores by symbol, from real rows only: a sample row is not a market reading and never counts. */
export function marketMomentum(signals: MomentumRow[]): Record<string, number> {
  return knownScores(signals.filter((signal) => !signal.sample));
}

/**
 * The scan behind the price part of some research scores: "the Thu 24 Dec scan", or "the latest scan" when the rows
 * carry no shared day. Undefined when none of them has a price part, so the scores are the written research alone.
 */
export function scanBehind(companies: ScoredCompany[], signals: MomentumRow[]): string | undefined {
  const measured = new Set(companies.filter((company) => company.score.momentumMeasured).map((company) => company.symbol));
  if (!measured.size) return undefined;
  const behind = signals.filter((signal) => !signal.sample && measured.has(signal.symbol));
  const days = new Set(behind.map((signal) => signal.scoredDay ?? null));
  const [day] = days;
  if (behind.length > 0 && behind.every((signal) => signal.onceADay)) return days.size === 1 && day ? `the once-a-day read of hourly prices, ${dayLabel(day)}` : 'the latest once-a-day read of hourly prices';
  if (behind.some((signal) => signal.onceADay)) return 'the latest scan and once-a-day read';
  return days.size === 1 && day ? `the ${dayLabel(day)} scan` : 'the latest scan';
}

function smallCompanies(momentum: Record<string, number>): ScoredCompany[] {
  return scoreThemeCompanies(undefined, momentum).filter((company) => SIZES.has(company.sizeBucket));
}

export function buildSmallCapsView(signals: MomentumRow[], fundMoves: StoredFundMove[] = []): SmallCapsView {
  const momentum = marketMomentum(signals);
  // Several signals counts real signals only: an example award or backer is never one of the two.
  const several = new Set(topConvergence(buildSignalIntelligence(momentum, undefined, fundMoves, REAL_BACKING_ONLY), Number.POSITIVE_INFINITY).map((entry) => entry.entity));
  const companies = smallCompanies(momentum);
  return {
    scan: scanBehind(companies, signals),
    rows: companies.map((company) => ({
      symbol: company.symbol,
      name: company.name,
      theme: company.theme,
      score: company.score.total,
      sub: stepWords(company),
      several: several.has(company.symbol),
    })),
    themes: getThemes().map((theme) => ({ slug: theme.slug, label: themeChipLabel(theme.slug, theme.name) })),
  };
}

/**
 * "Government: US Navy" or "Government, big tech: US Navy, Hyperscaler data-centre capex". One wrapping
 * line under the row's name, as the names run long and a value does not wrap.
 */
function backingLine(backing: { government: boolean; bigTech: boolean; smartMoney: boolean; smartMoneyPeriod?: string; sources: Array<{ name: string }> }, fundStatus: FundFilingsStatus = 'read'): string {
  const base = backingWords(backing);
  const unknown = fundStatusWords(fundStatus);
  // Could not look is not the same as nothing found: say so, never "None on record" for fund backing.
  if (!unknown) return base;
  const note = `${unknown.charAt(0).toUpperCase()}${unknown.slice(1)}`;
  return base === 'None on record' ? note : `${base}. ${note}`;
}

function backingWords(backing: { government: boolean; bigTech: boolean; smartMoney: boolean; smartMoneyPeriod?: string; sources: Array<{ name: string }> }): string {
  const kinds = [backing.government && 'government', backing.bigTech && 'big tech', backing.smartMoney && `smart money (${quarterEnded(backing.smartMoneyPeriod ?? '')})`].filter((kind): kind is string => Boolean(kind));
  const names = [...new Set(backing.sources.map((source) => source.name))];
  if (!kinds.length) return names.length ? names.join(', ') : 'None on record';
  const said = kinds.join(', ');
  const words = `${said.charAt(0).toUpperCase()}${said.slice(1)}`;
  return names.length ? `${words}: ${names.join(', ')}` : words;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "3 Sep 2026" for a backing date, in UTC so the day does not move with the reader's zone. */
function backingDate(iso: string | undefined): string | undefined {
  const at = iso ? new Date(iso) : null;
  if (!at || Number.isNaN(at.getTime())) return undefined;
  return `${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]} ${at.getUTCFullYear()}`;
}

/** Where the company sits in its theme's value chain, or the theme itself when the chain does not place it. */
function chainPosition(company: ScoredCompany) {
  const positions = companyChainPosition(company.symbol)?.positions ?? [];
  return positions.find((entry) => entry.themeSlug === company.theme) ?? positions[0];
}

/** What a company does, in a few words: its own words from the research, else its value-chain step, else the theme's plain name. */
function stepWords(company: ScoredCompany): string {
  return company.whatItDoes ?? chainPosition(company)?.node.name ?? plainThemeName(getTheme(company.theme)?.name ?? company.theme);
}

/**
 * One part with its figure in words: its own where the research holds some (the theme, the step), else High, Medium
 * or Low by the cut points an opened theme uses. The bar carries the figure.
 */
const part = (name: string, score: number, words?: string): SmallCapPart => ({ name, reading: words ?? crowdingWord(score), share: score / 100 });

/** Price momentum is the scan's, not the June research's, so it gives the scan's own day where the row carries one. */
const momentumWords = (score: number, row: MomentumRow | undefined): string =>
  row?.scoredDay ? `${crowdingWord(score)}, ${row.onceADay ? 'once-a-day read' : 'scan'} of ${dayLabel(row.scoredDay)}` : crowdingWord(score);

/**
 * The opened name. `scanFailed` is a failed read of today's scan: the price momentum part then says
 * so, rather than "Not scanned yet", which is for a name the scan does not cover. `run` is the last scan: a name it
 * covered and could not score says that instead.
 */
export function buildSmallCapDetail(symbol: string, signals: MomentumRow[], scanFailed = false, fundMoves: StoredFundMove[] = [], fundStatus: FundFilingsStatus = 'read', run?: ScannerRun): SmallCapDetail | null {
  const momentum = marketMomentum(signals);
  const scanned = signals.find((signal) => !signal.sample && signal.symbol === symbol.toUpperCase());
  const company = smallCompanies(momentum).find((candidate) => candidate.symbol === symbol.toUpperCase());
  if (!company) return null;

  const theme = getTheme(company.theme);
  const themeName = plainThemeName(theme?.name ?? company.theme);
  const nodes = company.nodes.map(getNode).filter((node): node is SupplyChainNode => Boolean(node));
  const pinch = nodes.reduce<SupplyChainNode | undefined>((best, node) => (!best || node.bottleneck > best.bottleneck ? node : best), undefined);
  const position = chainPosition(company);
  const tiers = traceThemeChain(company.theme)?.tiers ?? [];
  const step = position ? tiers.findIndex((tier) => tier.nodes.some((entry) => entry.node.id === position.node.id)) : -1;
  const life = buildLifecycleCandidates(momentum, fundMoves).find((candidate) => candidate.symbol === company.symbol);
  const score = company.score;
  const noScore = score.momentumMeasured ? undefined : noScoreFrom(run, company.symbol);

  const evidence: SmallCapLine[] = [];
  const sources: SmallCapSource[] = [];
  if (life) {
    const disclosed = life.backing.sources;
    const check = BACKING_CHECKS[company.symbol];
    const none = backingLine(life.backing, fundStatus);
    // A search that found nothing says so with its day; a filing or research backer found since wins.
    const searched = check && !disclosed.length && none.startsWith('None on record');
    evidence.push({ name: 'Disclosed backing', second: searched ? none.replace('None on record', `No disclosed backer found, checked ${backingDate(check.checkedOn)}`) : none });
    // Each government backer in full: who, what the money is for, and when. Home only
    // counts these names, so this is where a note is read.
    for (const source of disclosed) {
      if (source.url && source.checkedOn) sources.push({ name: source.sourceName ?? source.name, href: source.url, checkedOn: source.checkedOn });
      if (source.kind !== 'government' || !source.detail.trim()) continue;
      evidence.push({ name: source.name, second: source.detail.trim(), value: backingDate(source.date) });
    }
    for (const note of check?.notes ?? []) {
      evidence.push({ name: note.name, second: note.text, value: backingDate(note.date) });
      sources.push({ name: note.source, href: note.url, checkedOn: check!.checkedOn });
    }
    evidence.push({ name: 'Stage', value: LIFECYCLE_LABEL[life.stage] });
  }
  if (position && step >= 0) {
    evidence.push({ name: 'Value chain', second: `${position.node.name} · step ${step + 1} of ${tiers.length}` });
  }
  // The penalty is taken off the total; it is listed only when it takes something off.
  if (score.riskPenalty >= 1) {
    evidence.push({ name: 'Risk taken off', second: company.risks[0], value: `-${score.riskPenalty}` });
  }

  return {
    symbol: company.symbol,
    name: company.name,
    sub: `${company.name} · ${stepWords(company)}`,
    themeSlug: company.theme,
    score: score.total,
    parts: [
      part('Fits the theme', score.themeFit, themeName),
      part('Sits at a bottleneck', score.bottleneck, pinch?.name),
      part('Evidence', score.evidence),
      score.momentumMeasured ? part('Price momentum', score.momentum, momentumWords(score.momentum, scanned)) : { name: 'Price momentum', reading: scanFailed ? 'Data unavailable' : noScore ? noScoreReading(noScore) : 'Not scanned yet', share: null },
      part('Quality', score.financialQuality),
      part('Easy to trade', score.liquidity),
    ],
    why: company.whyItMatters,
    evidence,
    sources,
    noScore,
  };
}
