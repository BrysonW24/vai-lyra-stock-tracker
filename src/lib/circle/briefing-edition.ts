import { escapeHtml as esc } from '@/lib/notifications/telegram-templates';
import type { WorldSnapshot } from '@/lib/world/compute';
import type { Headline } from '@/lib/world/news';
import { WORLD_INSTRUMENTS } from '@/lib/world/instruments';
import { detectInjectionAttempt } from '@/lib/ai/guardrails/injection';
import type { LiveFiling } from '@/lib/sec/filings-live';
import { SYDNEY } from '@/lib/notifications/briefing-mode';
import type { PulseInputs } from './pulse-inputs';

export type Edition = 'morning' | 'noon' | 'evening';
const slots = new Map<number, Edition>([
  [8, 'morning'],
  [12, 'noon'],
  [18, 'evening'],
]);
export function currentEdition(ms: number) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: SYDNEY,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(ms);
  const value = (type: string) => parts.find((p) => p.type === type)!.value;
  const slot = slots.get(Number(value('hour')));
  if (!slot || Number(value('minute')) >= 15) return null;
  // The midday read is for trading days in Sydney: Monday to Friday.
  if (slot === 'noon' && [0, 6].includes(new Date(`${value('year')}-${value('month')}-${value('day')}T12:00:00Z`).getUTCDay())) return null;
  return { slot, date: `${value('year')}-${value('month')}-${value('day')}` };
}
export type Window = NonNullable<ReturnType<typeof currentEdition>>;
export type Scan = {
  symbol: string;
  signal_status: string;
  candle_time: string;
  signal_score?: number | null;
  raw_payload: {
    distance_from_60_period_low?: number;
    volume_ratio?: number;
    price_vs_sma_20?: number;
    close?: number;
  } | null;
};
/** A move market-events.ts recorded: a name, theme or index past its threshold, or a drawdown. */
export type MarketEvent = {
  id: string;
  kind: string;
  subject: string;
  session_date: string;
  direction: string | null;
  move_pct: number | string | null;
  thread_day: number | null;
  /** When Lyra recorded it, ISO: a later read shows only what came after the one before. */
  detected_at?: string;
};
export type Company = { symbol: string; company_name: string | null; industry: string | null };
export type Earning = { symbol: string; date: string; source: string | null };
export type CalendarItem = { event_date: string; title: string; importance: string | null; source_name: string | null };
export type Ipo = {
  symbol: string | null;
  company_name: string;
  ipo_date: string | null;
  exchange: string | null;
  status: string | null;
  offer_price: number | string | null;
};

/** A headline, with the companies the news worker found named in it, and when Lyra first stored it (a feed read live has no such time). */
export type Story = Headline & { symbols?: string[]; storedAt?: string | null };

export interface Inputs extends PulseInputs {
  /** The world board. Null when it could not be read: every section drawn from it is then left out. */
  world: WorldSnapshot | null;
  headlines: Story[];
  /** The scan's latest hourly bar, and the last bar of the session before it. */
  scans: Scan[];
  prior?: Scan[];
  reports: LiveFiling[];
  /** The reader's own active holdings and watchlist: symbols only, plus the level they set. */
  holdings?: string[];
  watched?: Array<{ symbol: string; target_price: number | string | null }>;
  companies?: Company[];
  events?: MarketEvent[];
  earnings?: Earning[];
  calendar?: CalendarItem[];
  /** Set when the calendar or the results dates could not be read: an empty list then says nothing. */
  calendarUnread?: boolean;
  earningsUnread?: boolean;
  ipos?: Ipo[];
  mutedSymbols?: string[];
  mutedThemes?: string[];
  previous: Set<string>;
  /**
   * For a reader on two reads a day (the friends circle, a connected account): when their read before
   * this one went out, or null when none is on record. Left out for the three Sydney reads, which follow
   * each other on the clock.
   */
  lastRead?: number | null;
}

export const hour = 3_600_000;
export const day = 24 * hour;
/** A stored figure, which may be text, as a number. Null when it is not one. */
export const finite = (value: unknown): number | null => {
  const n = typeof value === 'string' ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};
export const signed = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(1)}%`;
export const dollars = (n: number) =>
  n >= 1e9 ? `US$${(n / 1e9).toFixed(1).replace(/\.0$/, '')}B` : n >= 1e6 ? `US$${Math.round(n / 1e6)}M` : `US$${Math.round(n / 1e3)}K`;
export const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;
export const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * day).toISOString().slice(0, 10);
export const stamp = (date: string) =>
  new Date(date).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const valid = (s: string) => /^[A-Z][A-Z0-9.-]{0,11}$/.test(s);
export const inPast = (at: string, ms: number, age: number) => ms - Date.parse(at) >= 0 && ms - Date.parse(at) <= age;
export const link = (href: string, name: string) => `<a href="${esc(href)}">${esc(name)}</a>`;
export function https(raw: string) {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && !u.username && !u.password && u.href.length <= 450 ? u : null;
  } catch {
    return null;
  }
}
/** What a headline is about, for its place in the list. */
const themes = [
  { id: 'chips', terms: /\b(chips?|semiconductors?|TSMC|foundr(?:y|ies)|Nvidia|ASML|AMD|Broadcom)\b/i },
  { id: 'robotics', terms: /\b(robot\w*|automation|humanoids?|autonomous)\b/i },
  { id: 'quantum', terms: /\b(quantum|qubits?|IonQ|Rigetti)\b/i },
  { id: 'ai', terms: /\b(AI|artificial intelligence|data cent(?:er|re)s?|OpenAI|Anthropic|GPU\w*)\b/i },
  // The founder, 24 Dec 2026: "I also want Cyber added to themes". The world board already carries the theme (sixteen names).
  // "Cyber" and "zero-day" count only with a security word beside them: a Cybertruck, Cyber Monday and zero-day options are not security news.
  {
    id: 'cybersecurity',
    terms:
      /\b(cyber[- ]?(?:security|attack\w*|crime\w*|criminals?|threats?|defen[cs]e|incidents?|espionage|insurance|breach\w*|warfare|resilience|stocks?|firms?|spending)|ransomware|malware|data breach(?:es)?|hack(?:ed|ers?)|hacking (?:group|gang|campaign|attack|spree)s?|zero[- ]day (?:flaw|bug|exploit|vulnerabilit(?:y|ies)|attack|hole)s?|CrowdStrike|Palo Alto Networks|Fortinet|Zscaler)\b/i,
  },
];
const deal =
  /\b(invest(?:s|ment|ing)?|funding|stake|backs|acqui\w+|merg\w+|partner\w*|contracts?|collaborat\w+|supply|deals?|orders?|ventures?|joint venture|signs|awards?|teams up|supplier\w*)\b/i;
export const themeOf = (symbol: string) => WORLD_INSTRUMENTS.find((i) => i.symbol === symbol)?.themes ?? [];

/** One scanned name's last session: its close and score against the session before. */
export interface NameDay {
  symbol: string;
  close: number | null;
  change: number | null;
  status: string;
  priorStatus: string | undefined;
  score: number | null;
  priorScore: number | null;
  /** Percent above its 60-bar low. */
  low: number | null;
  /** Volume against its average. */
  volume: number | null;
}

export function nameDays(scans: Scan[], prior: Scan[]): { days: Map<string, NameDay>; session: string | null } {
  const last = scans.map((s) => s.candle_time).sort().at(-1);
  const before = new Map(prior.map((s) => [s.symbol, s]));
  const days = new Map<string, NameDay>();
  for (const s of scans) {
    if (s.candle_time !== last || !valid(s.symbol) || days.has(s.symbol)) continue;
    const close = finite(s.raw_payload?.close);
    const was = before.get(s.symbol);
    const priorClose = finite(was?.raw_payload?.close);
    days.set(s.symbol, {
      symbol: s.symbol,
      close,
      change: close !== null && priorClose !== null && priorClose > 0 ? 100 * (close / priorClose - 1) : null,
      status: s.signal_status,
      priorStatus: was?.signal_status,
      score: finite(s.signal_score),
      priorScore: finite(was?.signal_score),
      low: finite(s.raw_payload?.distance_from_60_period_low),
      volume: finite(s.raw_payload?.volume_ratio),
    });
  }
  return { days, session: last ? new Date(last).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }) : null };
}

export function articles(input: Pick<Inputs, 'headlines' | 'previous'>, ms: number) {
  const seen = new Set<string>();
  return input.headlines
    .flatMap((article) => {
      const url = https(article.url);
      const text = article.headline?.replace(/\s+/g, ' ').trim();
      const source = article.source?.trim();
      if (
        !url ||
        !source ||
        !text ||
        text.length > 180 ||
        source.length > 48 ||
        !inPast(article.at, ms, 30 * hour) ||
        detectInjectionAttempt(text) ||
        detectInjectionAttempt(source)
      )
        return [];
      const title = text.toLowerCase().replace(/[^a-z0-9]+/g, '');
      const key = url.origin + url.pathname + url.search;
      if (input.previous.has(title) || input.previous.has(key) || seen.has(title) || seen.has(key)) return [];
      seen.add(key);
      seen.add(title);
      const rank = (themes.some((t) => t.terms.test(text)) ? 4 : 0) + (deal.test(text) ? 3 : 0) - (ms - Date.parse(article.at)) / (8 * hour);
      // When it reached Lyra: when it was stored, if that was after it was published, and never later than now.
      const stored = Date.parse(article.storedAt ?? '');
      const arrived = new Date(Math.min(ms, Math.max(Date.parse(article.at), Number.isFinite(stored) ? stored : 0))).toISOString();
      return [{ key, title, rank, source, text, url: url.href, at: article.at, arrived, symbols: (article.symbols ?? []).filter(valid) }];
    })
    .sort((a, b) => b.rank - a.rank);
}

/** What an 8-K says happened, in plain words. */
const FILED: Record<string, string> = {
  'material agreement': 'signed a material agreement',
  'agreement ended': 'ended a material agreement',
  'acquisition or sale completed': 'completed an acquisition or sale',
  'new debt': 'took on new debt',
  'results of operations': 'reported results',
};

/** The deals and results companies filed with the SEC in the last week. */
export function companyReports(input: Pick<Inputs, 'reports' | 'previous'>, ms: number) {
  return input.reports.flatMap((f) => {
    const u = https(f.url);
    if (
      u?.hostname !== 'www.sec.gov' ||
      !u.pathname.startsWith('/Archives/edgar/data/') ||
      !valid(f.symbol) ||
      f.form !== '8-K' ||
      !inPast(f.filed, ms, 7 * day) ||
      input.previous.has(u.href)
    )
      return [];
    const topic = f.covers.match(
      /material agreement|agreement ended|acquisition or sale completed|new debt|results of operations/,
    );
    if (!topic) return [];
    const said = FILED[topic[0]]!;
    return [
      {
        symbols: [f.symbol],
        key: u.href,
        at: f.filed,
        readAt: f.readAt,
        said,
        short: `${link(u.href, said)} (SEC filing, ${esc(stamp(f.filed))})`,
      },
    ];
  });
}
