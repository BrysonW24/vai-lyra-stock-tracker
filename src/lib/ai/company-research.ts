/** Evidence about a named business, separate from the scanner's score and the reader's book. */
import { knownGroupName } from '@/lib/group-names';
import { RESEARCH_AS_OF } from '@/lib/research-as-of';
import { companyChainPosition } from '@/lib/value-chain';
import { getTheme, THEME_COMPANIES } from '@/lib/world-radar';
import { detectInjectionAttempt } from '@/lib/ai/guardrails/injection';
import { containsPaymentCard } from '@/lib/ai/guardrails/privacy';
import type { DashboardData, SignalRow } from '@/types/scanner';

export interface ResearchLine {
  title: string;
  detail: string;
  more?: string[];
  url?: string;
}
export interface CompanyResearch {
  symbol: string;
  lines: ResearchLine[];
}

const clean = (label: string) => label.replace(/\s+/g, ' ').trim();
export function sourceText(text: string | undefined, max: number): string | null {
  if (!text || text.length > max || containsPaymentCard(text) || detectInjectionAttempt(text) ||
    /[<>\u200B-\u200F\u202A-\u202E\u2066-\u2069]|https?:\/\/|\S+@\S+/i.test(text)) return null;
  return clean(text) || null;
}

function industry(value?: string) {
  const label = sourceText(value, 58);
  return label && /^[a-z][a-z &.,()/+-]+$/i.test(label) && !/^(unknown|unspecified|n\/a|other|unclassified|none|not available)$/i.test(label) ? label : null;
}

function basis(row: SignalRow) {
  if (row.scoredOn === 'daily') {
    const day = row.scoredDay ?? row.scoredThrough;
    return day && /^\d{4}-\d\d-\d\d$/.test(day) ? 'daily close ' + day : null;
  }
  return row.lastUpdated && Number.isFinite(Date.parse(row.lastUpdated)) ? 'hourly scan ' + new Date(row.lastUpdated).toISOString() : null;
}

const signed = (n: number) => n > 0 ? '+' + n : String(n);

/** Compare the whole matched set, never just the best performing names. Never infer an industry from a theme. */
function peerLines(data: DashboardData, target: SignalRow): ResearchLine[] {
  const names = new Map((data.tickers ?? []).map((ticker) => [ticker.symbol, ticker]));
  const ticker = names.get(target.symbol);
  const sector = industry(ticker?.industry);
  const group = knownGroupName(ticker?.category);
  const label = sector ?? group;
  if (!label) return [];
  const peers = [...new Map(data.signals.filter((s) => {
    const other = names.get(s.symbol);
    if (s.sample || s.symbol === target.symbol || !other || other.isActive === false || !/^[A-Z0-9.-]{1,14}$/.test(s.symbol)) return false;
    return sector ? industry(other.industry)?.toLowerCase() === sector.toLowerCase() : group === knownGroupName(other.category);
  }).map((s) => [s.symbol, s])).values()].sort((a, b) => a.symbol.localeCompare(b.symbol));
  const date = basis(target);
  const comparable = peers.filter((s) => date && basis(s) === date && Number.isFinite(s.score) && Number.isFinite(s.scoreDelta));
  const movers = comparable.filter((s) => s.scoreDelta! > 0).length;
  const sample = (comparable.length ? comparable : peers).slice(0, 3).map((s) => s.symbol);
  const rows: ResearchLine[] = [{ title: sector ? 'Industry' : 'Scan group', detail: label + '.', more: sample.length ? ['Others in this group include ' + sample.join(', ') + '.'] : [] }];
  if (date && comparable.length >= 2 && Number.isFinite(target.scoreDelta) && Number.isFinite(target.score)) {
    const down = comparable.filter((s) => s.scoreDelta! < 0).length;
    const flat = comparable.length - movers - down;
    rows.push({
      title: 'Score changes',
      detail: target.symbol + ' ' + signed(target.scoreDelta!) + ' points.',
      more: [
        'Of ' + comparable.length + ' other names with comparable scores, ' +
          movers + ' rose, ' + down + ' fell and ' + flat + ' held steady.',
        'Lyra ' + date + '.',
      ],
    });
  }
  return rows;
}

function editorialLines(symbol: string): ResearchLine[] {
  const business = THEME_COMPANIES.find((c) => c.symbol === symbol);
  if (!business) return [];
  const theme = getTheme(business.theme);
  const position = companyChainPosition(symbol);
  const nodes = position?.positions ?? [];
  const subjects = [...new Set(nodes.map((p) => p.themeName))].slice(0, 3);
  const label = subjects.length ? subjects.join(', ') : theme?.name;
  const lines: ResearchLine[] = [];
  if (label) lines.push({ title: 'Theme notes, ' + RESEARCH_AS_OF, detail: label + '.', more: [business.whatItDoes || business.whyItMatters] });
  const tight = nodes.slice().sort((a, b) => b.node.bottleneck - a.node.bottleneck)[0]?.node;
  if (tight) {
    const adjacent = THEME_COMPANIES.filter((c) => c.symbol !== symbol && c.nodes.includes(tight.id)).slice(0, 2).map((c) => c.symbol);
    const inputs = tight.commodities.slice(0, 3);
    lines.push({
      title: 'Supply chain',
      detail: tight.name + '.',
      more: [
        tight.whyItMatters,
        ...(inputs.length ? ['Inputs include ' + inputs.join(', ') + '.'] : []),
        ...(adjacent.length ? ['Other companies mapped here include ' + adjacent.join(', ') + '.'] : []),
      ],
    });
  }
  if (theme?.falsifier) lines.push({ title: 'What could weaken the theme', detail: theme.falsifier });
  return lines;
}

/** Company evidence is gathered for this many names a question: each one is several reads. */
const NAMES_LOOKED_UP = 2;

/** Explicit names take priority over an unrelated open page or a previous question. */
export function researchFor(data: DashboardData, symbols: readonly string[]): CompanyResearch[] {
  if (data.unavailable || data.mode === 'demo') return [];
  return [...new Set(symbols)].slice(0, NAMES_LOOKED_UP).flatMap((symbol) => {
    const signal = data.signals.find((s) => s.symbol === symbol && !s.sample);
    if (!signal) return [];
    const lines = [...peerLines(data, signal), ...editorialLines(symbol)];
    return [{ symbol, lines }];
  });
}

/** The scanned names a question gave beyond the ones `researchFor` gathers evidence for. None is dropped without a word. */
export function namesNotLookedUp(data: DashboardData, symbols: readonly string[]): string[] {
  if (data.unavailable || data.mode === 'demo') return [];
  return [...new Set(symbols)].slice(NAMES_LOOKED_UP).filter((symbol) => data.signals.some((s) => s.symbol === symbol && !s.sample));
}

/**
 * What is said of those names, to the model as evidence and to the reader beside the answer. Each still has its
 * score: it is the company records (industry, accounts, news, contracts, insider filings) that were not read.
 */
export function notLookedUpLines(names: readonly string[]): string[] {
  if (!names.length) return [];
  const one = names.length === 1;
  const list = one ? names[0]! : names.slice(0, -1).join(', ') + ' and ' + names.at(-1);
  return [
    `${list} ${one ? 'was named too, and its' : 'were named too, and their'} company records were not looked up for this answer.`,
    `Ask looks up two companies a question, so ask about ${one ? list : 'each of them'} on its own.`,
  ];
}

/** The evidence as the model is sent it: each company's lines, then the fact of any name that was not looked up. */
export function researchText(research: CompanyResearch[], notLookedUp: readonly string[] = []): string {
  const companies = research.filter((entry) => entry.lines.length).map(({ symbol, lines }) =>
    [symbol, ...lines.map((line) => line.title + ': ' + [line.detail, ...(line.more ?? [])].join(' '))].join('\n'));
  // The reader's note also says what to do about it; the model is given the fact alone.
  return [...companies, ...notLookedUpLines(notLookedUp).slice(0, 1)].join('\n\n');
}
