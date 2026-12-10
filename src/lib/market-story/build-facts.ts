import type { Fact, FactSource } from './types';
import { formatCalendarDate, formatInZone } from './zone';

export interface StorySnapshot {
  capturedAt: string;
  source: 'live' | 'sample' | 'unavailable';
  regime: 'risk_on' | 'neutral' | 'risk_off';
  sp500ChangePct: number | null;
  nasdaqChangePct: number | null;
  dowChangePct: number | null;
  vixPrice: number | null;
  vixChangePct: number | null;
  oilChangePct: number | null;
  yield10yChangePct: number | null;
  goldChangePct: number | null;
}

export interface StorySignal {
  symbol: string;
  companyName: string;
  score: number;
  scoreDelta: number;
  status: string;
  priceChange1d: number;
  lastUpdated: string;
}

export interface StoryCatalyst {
  id: string;
  title: string;
  /** YYYY-MM-DD. */
  date: string;
  dateConfidence: 'confirmed' | 'expected' | 'rumored';
  tickers: string[];
  category: string;
  /** Whole days from today; negative = passed. */
  daysUntil: number;
  sources?: Array<{ name: string; domain: string }>;
}

export interface StoryHeadline {
  headline: string;
  source: string;
  url: string;
  at: string;
}

/** An official release or filing (Fed, RBA, ABS, BLS, EDGAR): a dated item from a primary source. */
export interface StoryOfficialItem {
  id: string;
  title: string;
  publisher: string;
  url: string;
  at: string;
  /** Tickers, for a filing. Empty for a macro release. */
  symbols?: string[];
}

/** Many independent sources pointing at one name or theme (row 526). The shape is shared with Lyra-data. */
export interface StoryCrossover {
  id: string;
  subject: string;
  /** A ticker when the subject is a listed name, otherwise a theme. */
  symbol?: string;
  sourceCount: number;
  sources: Array<{ name: string; url: string }>;
  windowHours: number;
  firstSeenAt: string;
}

export interface StoryInputs {
  now: Date;
  timeZone: string;
  snapshot: StorySnapshot | null;
  signals: StorySignal[];
  /** Upper-case tickers. Held first, then watched. Empty for a visitor with no book. */
  held: string[];
  watched: string[];
  catalysts: StoryCatalyst[];
  headlines: StoryHeadline[];
  official: StoryOfficialItem[];
  crossovers: StoryCrossover[];
}

export const SCAN_SOURCE: FactSource = { name: 'Lyra scan', url: '/radar' };
export const MARKET_SOURCE: FactSource = { name: 'Lyra market snapshot', url: '/economy' };
export const CALENDAR_SOURCE: FactSource = { name: 'Lyra calendar', url: '/calendar' };

const STATUS_WORDS: Record<string, string> = {
  strong_setup: 'strong setup',
  watchlist_setup: 'watchlist setup',
  no_signal: 'no signal',
  weakening: 'weakening',
  invalidated: 'invalidated',
  overextended: 'overextended',
};

const HEADLINE_MAX_AGE_HOURS = 36;
const NAME_MOVE_MIN_PCT = 3;
const INDEX_MOVE_MIN_PCT = 0.3;

const pct = (n: number): string => `${n > 0 ? '+' : n < 0 ? '-' : ''}${Math.abs(n).toFixed(1)}%`;
const signed = (n: number): string => (n > 0 ? `+${Math.round(n)}` : `${Math.round(n)}`);
const upper = (list: string[]): string[] => list.map((s) => s.toUpperCase());
const ageHours = (iso: string, now: Date): number => (now.getTime() - new Date(iso).getTime()) / 3_600_000;

const REGIME_WORDS = { risk_on: 'risk-on', neutral: 'neutral', risk_off: 'risk-off' } as const;

/** Beat 1: what moved. Index moves, the regime, and one cross-asset fact only when it is unusual. */
function movedFacts(input: StoryInputs): Fact[] {
  const { snapshot } = input;
  if (!snapshot || snapshot.source !== 'live') return [];
  const facts: Fact[] = [];
  const at = snapshot.capturedAt;
  const parts: Array<[string, number | null]> = [
    ['S&P 500', snapshot.sp500ChangePct],
    ['Nasdaq', snapshot.nasdaqChangePct],
    ['Dow', snapshot.dowChangePct],
  ];
  const present = parts.filter((p): p is [string, number] => typeof p[1] === 'number');
  if (present.length > 0 && present.some(([, v]) => Math.abs(v) >= INDEX_MOVE_MIN_PCT)) {
    const line = present.map(([name, v]) => `${name} ${pct(v)}`).join(', ');
    facts.push({
      id: `index_move:${at}`,
      kind: 'index_move',
      beat: 'moved',
      text: `${line} (as of ${formatInZone(at, input.timeZone)}).`,
      values: Object.fromEntries(present),
      observedAt: at,
      source: MARKET_SOURCE,
      symbols: [],
    });
  }
  facts.push({
    id: `regime:${at}`,
    kind: 'regime',
    beat: 'moved',
    text: `Lyra reads the market regime as ${REGIME_WORDS[snapshot.regime]}.`,
    values: { regime: snapshot.regime },
    observedAt: at,
    source: MARKET_SOURCE,
    symbols: [],
  });
  const unusual: Array<[string, number | null, number]> = [
    ['VIX', snapshot.vixChangePct, 10],
    ['Oil', snapshot.oilChangePct, 3],
    ['The 10-year yield', snapshot.yield10yChangePct, 3],
    ['Gold', snapshot.goldChangePct, 2],
  ];
  const biggest = unusual
    .filter((u): u is [string, number, number] => typeof u[1] === 'number' && Math.abs(u[1]) >= u[2])
    .sort((a, b) => Math.abs(b[1]) / b[2] - Math.abs(a[1]) / a[2])[0];
  if (biggest) {
    facts.push({
      id: `cross_asset:${biggest[0]}:${at}`,
      kind: 'cross_asset',
      beat: 'moved',
      text: `${biggest[0]} ${pct(biggest[1])} on the day.`,
      values: { [biggest[0]]: biggest[1] },
      observedAt: at,
      source: MARKET_SOURCE,
      symbols: [],
    });
  }
  return facts;
}

/** The names the story is about: held first, then watched. A visitor with no book gets the scan's biggest mover. */
function focusSymbols(input: StoryInputs): { symbols: string[]; fromBook: boolean } {
  const book = [...new Set([...upper(input.held), ...upper(input.watched)])];
  const scanned = new Set(input.signals.map((s) => s.symbol.toUpperCase()));
  const inScan = book.filter((s) => scanned.has(s));
  if (inScan.length > 0) return { symbols: inScan, fromBook: true };
  return { symbols: [], fromBook: false };
}

function nameMoveFacts(input: StoryInputs): Fact[] {
  const { symbols, fromBook } = focusSymbols(input);
  const pool = fromBook ? input.signals.filter((s) => symbols.includes(s.symbol.toUpperCase())) : input.signals;
  const mover = [...pool].sort((a, b) => Math.abs(b.priceChange1d) - Math.abs(a.priceChange1d))[0];
  if (!mover || Math.abs(mover.priceChange1d) < NAME_MOVE_MIN_PCT) return [];
  const sym = mover.symbol.toUpperCase();
  return [
    {
      id: `name_move:${sym}:${mover.lastUpdated}`,
      kind: 'name_move',
      beat: 'moved',
      text: `${sym} ${pct(mover.priceChange1d)} on the day${fromBook ? ', the biggest move among the names you hold or watch' : ', the biggest move on the scan'}.`,
      values: { symbol: sym, change: mover.priceChange1d },
      observedAt: mover.lastUpdated,
      source: { name: 'Lyra scan', url: `/tickers/${sym}` },
      symbols: [sym],
    },
  ];
}

/** Beat 2: why - only a quoted, dated, linked source. */
function whyFacts(input: StoryInputs, moved: Fact[]): Fact[] {
  const movedSymbols = new Set(moved.flatMap((f) => f.symbols));
  const marketMoved = moved.some((f) => f.kind === 'index_move' || f.kind === 'cross_asset');
  const nameFor = (sym: string): string =>
    input.signals.find((s) => s.symbol.toUpperCase() === sym)?.companyName?.split(/[\s,.]/)[0]?.toLowerCase() ?? '';
  const mentions = (text: string): string[] => {
    const lower = text.toLowerCase();
    return [...movedSymbols].filter((sym) => new RegExp(`\\b${sym.toLowerCase()}\\b`).test(lower) || (nameFor(sym).length >= 4 && lower.includes(nameFor(sym))));
  };
  const out: Fact[] = [];
  const fresh = input.headlines.filter((h) => ageHours(h.at, input.now) >= 0 && ageHours(h.at, input.now) <= HEADLINE_MAX_AGE_HOURS && /^https?:\/\//.test(h.url));
  for (const h of fresh) {
    const syms = mentions(h.headline);
    if (syms.length === 0 && !(marketMoved && /\b(stocks?|markets?|wall street|nasdaq|s&p|dow|fed|yields?|oil|inflation)\b/i.test(h.headline))) continue;
    out.push({
      id: `headline:${h.url}`,
      kind: 'headline',
      beat: 'why',
      text: `Reported as: “${h.headline}” - ${h.source}, ${formatInZone(h.at, input.timeZone)}.`,
      values: {},
      observedAt: h.at,
      source: { name: h.source || 'Outlet', url: h.url },
      symbols: syms,
      quote: h.headline,
    });
  }
  for (const o of input.official) {
    if (ageHours(o.at, input.now) < 0 || ageHours(o.at, input.now) > HEADLINE_MAX_AGE_HOURS || !/^https?:\/\//.test(o.url)) continue;
    const syms = (o.symbols ?? []).map((s) => s.toUpperCase());
    const relevant = syms.length > 0 ? syms.some((s) => movedSymbols.has(s)) : marketMoved;
    if (!relevant) continue;
    out.push({
      id: `macro_release:${o.id}`,
      kind: 'macro_release',
      beat: 'why',
      text: `${o.publisher} published: “${o.title}” (${formatInZone(o.at, input.timeZone)}).`,
      values: {},
      observedAt: o.at,
      source: { name: o.publisher, url: o.url },
      symbols: syms,
      quote: o.title,
    });
  }
  // Newest first; two is plenty for a short story.
  return out.sort((a, b) => b.observedAt.localeCompare(a.observedAt)).slice(0, 2);
}

/** Beat 3: how it touches the reader's names. */
function yoursFacts(input: StoryInputs): Fact[] {
  const { symbols, fromBook } = focusSymbols(input);
  const rows = fromBook
    ? symbols.map((s) => input.signals.find((x) => x.symbol.toUpperCase() === s)).filter((x): x is StorySignal => Boolean(x)).slice(0, 4)
    : [];
  const facts: Fact[] = rows.map((r) => {
    const sym = r.symbol.toUpperCase();
    const held = upper(input.held).includes(sym);
    return {
      id: `name_read:${sym}:${r.lastUpdated}`,
      kind: 'name_read' as const,
      beat: 'yours' as const,
      text: `${sym} (${held ? 'held' : 'watched'}): score ${Math.round(r.score)} (${signed(r.scoreDelta)}), ${STATUS_WORDS[r.status] ?? r.status.replace(/_/g, ' ')}, ${pct(r.priceChange1d)} on the day.`,
      values: { symbol: sym, score: Math.round(r.score), scoreDelta: Math.round(r.scoreDelta), change: r.priceChange1d },
      observedAt: r.lastUpdated,
      source: { name: 'Lyra scan', url: `/tickers/${sym}` },
      symbols: [sym],
    };
  });
  const book = new Set(symbols);
  for (const c of input.crossovers) {
    const sym = c.symbol?.toUpperCase();
    if (!sym || !book.has(sym) || c.sources.length === 0) continue;
    facts.push({
      id: `crossover:${c.id}`,
      kind: 'crossover',
      beat: 'yours',
      text: `${c.sourceCount} independent sources mentioned ${c.subject} in the last ${Math.round(c.windowHours)} hours: ${c.sources.slice(0, 3).map((s) => s.name).join(', ')}.`,
      values: { count: c.sourceCount, window: c.windowHours },
      observedAt: c.firstSeenAt,
      source: { name: c.sources[0].name, url: c.sources[0].url },
      symbols: [sym],
    });
  }
  return facts;
}

/** Beat 4: what is next - dated items only, no forecasts. */
function nextFacts(input: StoryInputs): Fact[] {
  const { symbols } = focusSymbols(input);
  const book = new Set(symbols);
  const upcoming = input.catalysts
    .filter((c) => c.daysUntil >= 0 && c.daysUntil <= 14)
    .filter((c) => c.tickers.some((t) => book.has(t.toUpperCase())) || c.category === 'macro' || (book.size === 0 && c.dateConfidence === 'confirmed'))
    .sort((a, b) => a.daysUntil - b.daysUntil || a.id.localeCompare(b.id))
    .slice(0, 3);
  return upcoming.map((c) => ({
    id: `catalyst:${c.id}`,
    kind: 'catalyst' as const,
    beat: 'next' as const,
    text: `${formatCalendarDate(c.date)}: ${c.title} (${c.dateConfidence}).`,
    values: { date: c.date, daysUntil: c.daysUntil },
    observedAt: `${c.date}T00:00:00.000Z`,
    source: c.sources?.[0] ? { name: c.sources[0].name, url: `https://${c.sources[0].domain}` } : CALENDAR_SOURCE,
    symbols: c.tickers.map((t) => t.toUpperCase()),
  }));
}

/** Every fact the day supports, built by code from stored data. */
export function buildFacts(input: StoryInputs): Fact[] {
  const moved = [...movedFacts(input), ...nameMoveFacts(input)];
  return [...moved, ...whyFacts(input, moved), ...yoursFacts(input), ...nextFacts(input)];
}
