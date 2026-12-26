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
  /** Where this line's figures are from and their day, in words short enough to stand beside the closed list. */
  from?: string;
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

/**
 * "US$38 million" to stand beside "US$38,000,000". An answer that says an award the short way had its sentence cut
 * as an invented number, and the award went with it; the figure check only knows the forms it was sent. One
 * decimal, and "about" when that rounds. Null under a million, where the full figure is how it is said.
 */
export function usdInWords(amount: number): string | null {
  if (!Number.isFinite(amount) || amount < 1e6) return null;
  const billions = amount >= 999.95e6;
  const unit = billions ? 1e9 : 1e6;
  const short = Math.round((amount / unit) * 10) / 10;
  return (Math.round(short * unit) === Math.round(amount) ? '' : 'about ') + 'US$' + short + (billions ? ' billion' : ' million');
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

/** Explicit names take priority over an unrelated open page or a previous question. */
export function researchFor(data: DashboardData, symbols: readonly string[]): CompanyResearch[] {
  if (data.unavailable || data.mode === 'demo') return [];
  return [...new Set(symbols)].slice(0, 2).flatMap((symbol) => {
    const signal = data.signals.find((s) => s.symbol === symbol && !s.sample);
    if (!signal) return [];
    const lines = [...peerLines(data, signal), ...editorialLines(symbol)];
    return [{ symbol, lines }];
  });
}

export function researchText(research: CompanyResearch[]): string {
  return research.filter((entry) => entry.lines.length).map(({ symbol, lines }) =>
    [symbol, ...lines.map((line) => line.title + ': ' + [line.detail, ...(line.more ?? [])].join(' '))].join('\n')).join('\n\n');
}
