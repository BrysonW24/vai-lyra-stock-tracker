import type { Fact, FactSource } from './types';
import { daysUntilInZone, formatCalendarDate, formatInZone } from './zone';
import { worldEventFacts, type WorldEvent } from './world-events';
import { dayLabel } from '@/lib/local-day';
import { figureWhen, type StoryFigure } from './figure-day';
import type { MarketContextSnapshot } from '@/lib/market-context';
import { changeText, isKnown, NO_SCORE_YET } from '@/lib/score-words';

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
  /** Each figure's own trading day, and when an unfinished one last traded. */
  days?: MarketContextSnapshot['days'];
  movingAt?: MarketContextSnapshot['movingAt'];
}

export interface StorySignal {
  symbol: string;
  companyName: string;
  /** null = no score yet. */
  score: number | null;
  /** null = a first scan (nothing to compare with). */
  scoreDelta: number | null;
  status: string;
  /** NaN when the day's move is not known: it is never told as 0.0% and never ranked. */
  priceChange1d: number;
  /** The session the day's move is from. Absent when the row does not say. */
  move?: { day: string; open: boolean } | null;
  /** The close the score counts to. */
  scoreDay?: string | null;
  lastUpdated: string;
  /** When Lyra read it; null when the row's time is its price's own. Left out, the row's time is the read. */
  readAt?: string | null;
  /** Sample data is never told as today's news: a 'sample' signal makes no fact. */
  dataSource: 'live' | 'sample';
}

export interface StoryCatalyst {
  id: string;
  title: string;
  /** YYYY-MM-DD. */
  date: string;
  dateConfidence: 'confirmed' | 'expected' | 'rumored';
  tickers: string[];
  category: string;
  /** Sample catalysts are never told as dates to watch. */
  dataSource: 'live' | 'sample';
  sources?: Array<{ name: string; domain: string }>;
  /** When the date was read from its source; null when no time of day is stored. */
  readAt?: string | null;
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

/**
 * Many independent source families pointing at one name or theme (row 526, stored in migration 096).
 * This is the shape agreed with Lyra-data. The story may quote k, the family list and the links;
 * it never adds a direction, a forecast or the word "hype".
 */
export interface StoryCrossover {
  subject: { kind: 'symbol' | 'theme'; id: string };
  /** Exchange date, YYYY-MM-DD. */
  windowEnd: string;
  windowTradingDays?: number;
  /** Writer migration 101 uses a 14-calendar-day window, not trading days. */
  windowCalendarDays?: number;
  k: number;
  families: Array<{
    family: 'filings' | 'insider' | 'institutions' | 'awards' | 'tape' | 'market_events' | 'news';
    reading: string;
    sources: Array<{ name: string; url: string; readAt: string }>;
  }>;
  weights?: Array<{ kind: 'government' | 'domestic'; label: string; factor: number }>;
  wording?: string;
}

const FAMILY_WORDS: Record<StoryCrossover['families'][number]['family'], string> = {
  filings: 'company filings',
  insider: 'insider trades',
  institutions: 'institutional holdings',
  awards: 'contract awards',
  tape: 'price and volume',
  market_events: 'market events',
  news: 'news',
};

/** A gap in the news that was read: a day cut at the limit, a day that failed, or the whole read. `at` is an instant inside the UTC day, formatted for the reader in their own zone. */
export interface NewsNote { kind: 'cut' | 'unread' | 'all'; at?: string; limit?: number }

export interface StoryInputs {
  /** Solo has no Lyra scan, so a fact read from its price data never names one (row 600). */
  solo?: boolean;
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
  /** Validated outside-world reports. Empty until a source adapter is explicitly activated. */
  worldEvents?: WorldEvent[];
  /** A known zero differs from an unavailable crossover read. */
  crossoverStatus?: 'available' | 'unconfigured' | 'unavailable' | 'incomplete';
  /** What could not be read or was cut when the news was fetched; shown with the story, never hidden. */
  newsNotes?: NewsNote[];
  /**
   * ISO instant of the previous market close. A headline published before it cannot explain today's move.
   * null means NO such filter: headlines are then limited only by their age, so it fails open. The API
   * (/api/market-story, payloadForStory) always sets it, on market days and weekends alike.
   */
  previousCloseAt: string | null;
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

/** The day of a name's move, in words that follow it. */
function moveWhen(signal: StorySignal): string {
  if (!signal.move) return 'on the day';
  const day = dayLabel(signal.move.day);
  return signal.move.open ? `in the ${day} session so far` : `on ${day}`;
}
/** While a session is open the score still counts to the close before it, so it says which. */
const scoreWhen = (signal: StorySignal): string =>
  signal.scoreDay && signal.move?.open && signal.scoreDay !== signal.move.day ? ` at the ${dayLabel(signal.scoreDay)} close` : '';
const readOf = (signal: StorySignal): string => (signal.readAt === undefined ? signal.lastUpdated : (signal.readAt ?? ''));

const REGIME_WORDS = { risk_on: 'risk-on', neutral: 'neutral', risk_off: 'risk-off' } as const;

/** Beat 1: what moved. Index moves, the regime, and one cross-asset fact only when it is unusual. */
function movedFacts(input: StoryInputs): Fact[] {
  const { snapshot } = input;
  if (!snapshot || snapshot.source !== 'live') return [];
  const facts: Fact[] = [];
  const at = snapshot.capturedAt;
  const when = (figure: StoryFigure) => figureWhen(snapshot, figure, input.timeZone);
  const parts: Array<[string, number | null, StoryFigure]> = [
    ['S&P 500', snapshot.sp500ChangePct, 'sp500'],
    ['Nasdaq', snapshot.nasdaqChangePct, 'nasdaq'],
    ['Dow', snapshot.dowChangePct, 'dow'],
  ];
  const present = parts.filter((p): p is [string, number, StoryFigure] => typeof p[1] === 'number');
  if (present.length > 0 && present.some(([, v]) => Math.abs(v) >= INDEX_MOVE_MIN_PCT)) {
    // One time after the last figure when they share it; otherwise each has its own.
    const shared = new Set(present.map(([, , figure]) => when(figure))).size === 1;
    const line = present.map(([name, v, figure], i) => `${name} ${pct(v)}${!shared || i === present.length - 1 ? ` ${when(figure)}` : ''}`).join(', ');
    facts.push({
      id: `index_move:${at}`,
      kind: 'index_move',
      beat: 'moved',
      text: `${line}.`,
      values: Object.fromEntries(present.map(([name, v]) => [name, v])),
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
  const unusual: Array<[string, number | null, number, StoryFigure]> = [
    ['VIX', snapshot.vixChangePct, 10, 'vix'],
    ['Oil', snapshot.oilChangePct, 3, 'oil'],
    ['The 10-year yield', snapshot.yield10yChangePct, 3, 'yield_10y'],
    ['Gold', snapshot.goldChangePct, 2, 'gold'],
  ];
  const biggest = unusual
    .filter((u): u is [string, number, number, StoryFigure] => typeof u[1] === 'number' && Math.abs(u[1]) >= u[2])
    .sort((a, b) => Math.abs(b[1]) / b[2] - Math.abs(a[1]) / a[2])[0];
  if (biggest) {
    facts.push({
      id: `cross_asset:${biggest[0]}:${at}`,
      kind: 'cross_asset',
      beat: 'moved',
      text: `${biggest[0]} ${pct(biggest[1])} ${when(biggest[3])}.`,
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
  const pool = input.signals.filter((s) => isKnown(s.priceChange1d) && (!fromBook || symbols.includes(s.symbol.toUpperCase())));
  const mover = [...pool].sort((a, b) => Math.abs(b.priceChange1d) - Math.abs(a.priceChange1d))[0];
  if (!mover || Math.abs(mover.priceChange1d) < NAME_MOVE_MIN_PCT) return [];
  const sym = mover.symbol.toUpperCase();
  return [
    {
      id: `name_move:${sym}:${mover.lastUpdated}`,
      kind: 'name_move',
      beat: 'moved',
      text: `${sym} ${pct(mover.priceChange1d)} ${moveWhen(mover)}${fromBook ? ', the biggest move among the names you hold or watch' : ', the biggest move on the scan'}.`,
      values: { symbol: sym, change: mover.priceChange1d },
      observedAt: readOf(mover),
      source: { name: 'Lyra scan', url: `/tickers/${sym}` },
      symbols: [sym],
    },
  ];
}

/** Beat 2: why - only a quoted, dated, linked source. */
function whyFacts(input: StoryInputs, moved: Fact[]): Fact[] {
  const movedSymbols = new Set(moved.flatMap((f) => f.symbols));
  const marketMoved = moved.some((f) => f.kind === 'index_move' || f.kind === 'cross_asset');
  const escape = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // The whole company name (less a suffix like Inc or Corp) or the ticker, each on word boundaries:
  // "Meta" never matches "metals" and "Advanced" never matches "advanced economies".
  const nameFor = (sym: string): string =>
    (input.signals.find((s) => s.symbol.toUpperCase() === sym)?.companyName ?? '').replace(/[,.]/g, ' ').replace(/\b(inc|corp|corporation|co|company|ltd|limited|plc|holdings|group|class [a-c])\b/gi, ' ').replace(/\s+/g, ' ').trim();
  const mentions = (text: string): string[] =>
    [...movedSymbols].filter((sym) => {
      if (new RegExp(`\\b${escape(sym)}\\b`).test(text)) return true;
      const name = nameFor(sym);
      return name.length >= 4 && name.toUpperCase() !== sym && new RegExp(`\\b${escape(name)}\\b`, 'i').test(text);
    });
  const closeMs = input.previousCloseAt ? new Date(input.previousCloseAt).getTime() : null;
  // With the close before the session described, that close IS the window (a Friday headline is still
  // fair on a Tuesday after a holiday Monday, 80 hours on). Without one, fall back to the age cap.
  const withinWindow = (iso: string) => (closeMs === null ? ageHours(iso, input.now) <= HEADLINE_MAX_AGE_HOURS : new Date(iso).getTime() >= closeMs);
  const out: Fact[] = [];
  const fresh = input.headlines.filter((h) => ageHours(h.at, input.now) >= 0 && withinWindow(h.at) && /^https:\/\//.test(h.url));
  for (const h of fresh) {
    const syms = mentions(h.headline);
    if (syms.length === 0 && !(marketMoved && /\b(stocks?|markets?|wall street|nasdaq|s&p|dow|fed|yields?|oil|inflation)\b/i.test(h.headline))) continue;
    out.push({
      id: `headline:${h.url}`,
      kind: 'headline',
      beat: 'why',
      text: `Reported as: “${h.headline}” - ${h.source}, ${formatInZone(h.at, input.timeZone)}.`,
      values: {},
      observedAt: '',
      source: { name: h.source || 'Outlet', url: h.url, publishedAt: h.at },
      symbols: syms,
      quote: h.headline,
    });
  }
  for (const o of input.official) {
    if (ageHours(o.at, input.now) < 0 || !withinWindow(o.at) || !/^https:\/\//.test(o.url)) continue;
    const syms = (o.symbols ?? []).map((s) => s.toUpperCase());
    const relevant = syms.length > 0 ? syms.some((s) => movedSymbols.has(s)) : marketMoved;
    if (!relevant) continue;
    out.push({
      id: `macro_release:${o.id}`,
      kind: 'macro_release',
      beat: 'why',
      text: `${o.publisher} published: “${o.title}” (${formatInZone(o.at, input.timeZone)}).`,
      values: {},
      observedAt: '',
      source: { name: o.publisher, url: o.url, publishedAt: o.at },
      symbols: syms,
      quote: o.title,
    });
  }
  // Newest first; two is plenty for a short story.
  return out.sort((a, b) => (b.source.publishedAt ?? '').localeCompare(a.source.publishedAt ?? '')).slice(0, 2);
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
      text: `${sym} (${held ? 'held' : 'watched'}): ${isKnown(r.score) ? `score ${Math.round(r.score)} (${isKnown(r.scoreDelta) && Math.round(r.scoreDelta) !== 0 ? signed(r.scoreDelta) : changeText(r.scoreDelta, r.score)})${scoreWhen(r)}` : NO_SCORE_YET}, ${STATUS_WORDS[r.status] ?? r.status.replace(/_/g, ' ')}, ${isKnown(r.priceChange1d) ? `${pct(r.priceChange1d)} ${moveWhen(r)}` : "day's move not read"}.`,
      values: {
        symbol: sym,
        score: isKnown(r.score) ? Math.round(r.score) : NO_SCORE_YET,
        scoreDelta: isKnown(r.scoreDelta) ? Math.round(r.scoreDelta) : changeText(r.scoreDelta, r.score),
        ...(isKnown(r.priceChange1d) ? { change: r.priceChange1d } : {}),
      },
      observedAt: readOf(r),
      source: { name: 'Lyra scan', url: `/tickers/${sym}` },
      symbols: [sym],
    };
  });
  return facts;
}

/** "uranium-mining" -> "Uranium mining": a theme is shown by name, never by its slug. */
function themeName(slug: string): string {
  const words = slug.replace(/[-_]+/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : slug;
}

/**
 * Beat "agree": a name in the reader's book, or a theme, where independent source families line up.
 * Own beat, never "why": it says sources agree, not that they are the cause. Only https links are used.
 * The count printed is the number of families that are listed (each with a safe link); a crossover whose
 * stored k differs from that is dropped, so the page can never say "5 sources" and name two.
 */
export function crossoverFacts(crossovers: StoryCrossover[], book: Set<string>): Fact[] {
  const out: Fact[] = [];
  for (const c of crossovers) {
    const id = c.subject.id.toUpperCase();
    const isName = c.subject.kind === 'symbol';
    if (isName && !book.has(id)) continue;
    const safe = (url: string): boolean => /^https:\/\//i.test(url);
    const listed = c.families.filter((f) => f.sources.some((s) => safe(s.url)));
    const links: FactSource[] = listed.flatMap((f) => f.sources).filter((s) => safe(s.url)).map((s) => ({ name: s.name, url: s.url, readAt: s.readAt }));
    const windowDays = c.windowCalendarDays ?? c.windowTradingDays;
    if (links.length === 0 || c.k < 1 || listed.length !== c.k || !windowDays) continue;
    const families = listed.map((f) => FAMILY_WORDS[f.family]);
    const readAt = listed.flatMap((f) => f.sources.filter((s) => safe(s.url)).map((s) => s.readAt)).sort().at(-1) ?? c.windowEnd;
    out.push({
      id: `crossover:${c.subject.kind}:${id}:${c.windowEnd}`,
      kind: 'crossover',
      beat: 'agree',
      text: `${listed.length} ${listed.length === 1 ? 'source' : 'sources'} active on ${isName ? id : themeName(c.subject.id)} in the ${windowDays} ${c.windowCalendarDays ? 'calendar' : 'trading'} days to ${formatCalendarDate(c.windowEnd)}: ${families.join(', ')}.`,
      values: { count: listed.length, window: windowDays },
      observedAt: readAt,
      source: links[0],
      moreSources: links.slice(1),
      symbols: isName ? [id] : [],
    });
  }
  return out;
}

/** Beat 4: what is next - dated items only, no forecasts. */
function nextFacts(input: StoryInputs): Fact[] {
  const { symbols } = focusSymbols(input);
  const book = new Set(symbols);
  const upcoming = input.catalysts
    .map((c) => ({ ...c, daysUntil: daysUntilInZone(c.date, input.now, input.timeZone) }))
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
    observedAt: c.readAt ?? '',
    source: c.sources?.[0] ? { name: c.sources[0].name, url: `https://${c.sources[0].domain}` } : CALENDAR_SOURCE,
    symbols: c.tickers.map((t) => t.toUpperCase()),
  }));
}

/** Every fact the day supports, built by code from stored data. */
export function buildFacts(raw: StoryInputs): Fact[] {
  const input: StoryInputs = { ...raw, signals: raw.signals.filter((s) => s.dataSource === 'live'), catalysts: raw.catalysts.filter((c) => c.dataSource === 'live') };
  const moved = [...movedFacts(input), ...nameMoveFacts(input)];
  const { symbols } = focusSymbols(input);
  const agree = [...crossoverFacts(input.crossovers, new Set(symbols)), ...worldEventFacts(input.worldEvents ?? [], input.now)];
  return [...moved, ...whyFacts(input, moved), ...agree, ...yoursFacts(input), ...nextFacts(input)];
}
