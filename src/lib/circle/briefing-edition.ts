import { escapeHtml as esc } from '@/lib/notifications/telegram-templates';
import { edgarFilingUrl, type FilingRow } from '@/lib/investor-filings';
import { getInvestors } from '@/lib/world-radar';
import type { InstrumentMove, WorldSnapshot } from '@/lib/world/compute';
import type { Headline } from '@/lib/world/news';
import { WORLD_INSTRUMENTS } from '@/lib/world/instruments';
import { detectInjectionAttempt } from '@/lib/ai/guardrails/injection';
import type { LiveFiling } from '@/lib/sec/filings-live';
import type { MarketQuote } from '@/lib/market/quote';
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
export type Award = {
  award_date: string;
  source_url: string;
  agency: string;
  recipient: string;
  tickers: string[];
  amount_text: string;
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
export type Mood = { fear_greed: number | null; label: string | null };

/** A headline, with the companies the news worker found named in it. */
export type Story = Headline & { symbols?: string[] };

export interface Inputs extends PulseInputs {
  /** The world board. Null when it could not be read: every section drawn from it is then left out. */
  world: WorldSnapshot | null;
  headlines: Story[];
  /** The scan's latest hourly bar, and the last bar of the session before it. */
  scans: Scan[];
  prior?: Scan[];
  awards: Award[];
  filings: FilingRow[];
  reports: LiveFiling[];
  asx: MarketQuote[];
  /** The reader's own active holdings and watchlist: symbols only, plus the level they set. */
  holdings?: string[];
  watched?: Array<{ symbol: string; target_price: number | string | null }>;
  companies?: Company[];
  events?: MarketEvent[];
  earnings?: Earning[];
  calendar?: CalendarItem[];
  ipos?: Ipo[];
  mood?: Mood | null;
  mutedSymbols?: string[];
  mutedThemes?: string[];
  previous: Set<string>;
}

export const hour = 3_600_000;
export const day = 24 * hour;
export const signed = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(1)}%`;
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
export const themes = [
  { id: 'chips', name: 'Semiconductors', terms: /\b(chips?|semiconductors?|TSMC|foundr(?:y|ies)|Nvidia|ASML|AMD|Broadcom)\b/i },
  { id: 'robotics', name: 'Robotics', terms: /\b(robot\w*|automation|humanoids?|autonomous)\b/i },
  { id: 'quantum', name: 'Quantum', terms: /\b(quantum|qubits?|IonQ|Rigetti)\b/i },
  { id: 'ai', name: 'AI', terms: /\b(AI|artificial intelligence|data cent(?:er|re)s?|OpenAI|Anthropic|GPU\w*)\b/i },
];
const deal =
  /\b(invest(?:s|ment|ing)?|funding|stake|backs|acqui\w+|merg\w+|partner\w*|contracts?|collaborat\w+|supply|deals?|orders?|ventures?|joint venture|signs|awards?|teams up|supplier\w*)\b/i;
export const themeOf = (symbol: string) => WORLD_INSTRUMENTS.find((i) => i.symbol === symbol)?.themes ?? [];
const relative = (n: number) => `${Math.abs(n).toFixed(1)}% ${n < 0 ? 'below' : 'above'}`;

// Compare companies in the same session. A single outsized mover can pull an average
// in the opposite direction to most of the basket.
export function breadth(moves: InstrumentMove[], ms: number, slot: Edition) {
  const today = new Date(ms).toLocaleDateString('en-CA', { timeZone: SYDNEY });
  return themes.flatMap((t) => {
    const eligible = moves.filter(
      (m) =>
        m.kind === 'stock' &&
        m.themes?.includes(t.id) &&
        Number.isFinite(m.change5d) &&
        m.session <= today &&
        inPast(m.session, ms, 5 * day),
    );
    const sessions = [...new Set(eligible.map((m) => m.session))].sort().reverse();
    const names = sessions
      .map((date) => eligible.filter((m) => m.session === date))
      .find((group) => group.length >= 3 && group.length >= eligible.length / 2);
    if (!names) return [];
    const avg = names.reduce((sum, m) => sum + m.change5d!, 0) / names.length;
    const down = names.filter((m) => m.change5d! < 0).length;
    const up = names.filter((m) => m.change5d! > 0).length;
    const split = avg > 0 ? down > names.length / 2 : up > names.length / 2;
    const outlier = names.sort((a, b) => Math.abs(b.change5d! - avg) - Math.abs(a.change5d! - avg))[0]!;
    const fact = `${split ? 'yet ' : ''}${avg >= 0 ? down : up} of ${names.length} ${avg >= 0 ? 'fell' : 'rose'}`;
    const rest = (avg * names.length - outlier.change5d!) / (names.length - 1);
    const line = `<b>${t.name} averaged ${signed(avg)}</b> · ${fact}\n${esc(outlier.label)} ${signed(outlier.change5d!)} · without it, ${signed(rest)}\n5 sessions to ${stamp(outlier.session)}${names.some((m) => m.trading) ? ' (open)' : ''}`;
    const key = `theme/${t.id}/${outlier.session}`;
    const rank = Math.abs(avg) + (split ? 6 : 0) + (slot === 'evening' && names.some((m) => m.region === 'asia') ? 1 : 0);
    return [{ ...t, names, line, key, rank, avg, split }];
  });
}

export function articles(input: Inputs, ms: number) {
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
      const theme = themes.find((t) => t.terms.test(text));
      const rank = (theme ? 4 : 0) + (deal.test(text) ? 3 : 0) - (ms - Date.parse(article.at)) / (8 * hour);
      const time = new Date(article.at).toLocaleString('en-AU', {
        timeZone: SYDNEY,
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
      });
      const symbols = (article.symbols ?? []).filter(valid);
      return [{ key, title, theme, rank, source, text, url: url.href, at: article.at, symbols, line: `${link(url.href, text)}\n${esc(source)} · ${time}` }];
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
    return [
      {
        symbols: [f.symbol],
        key: u.href,
        kind: topic[0] === 'results of operations' ? 'results' : 'deal',
        at: f.filed,
        readAt: f.readAt,
        short: `${link(u.href, FILED[topic[0]]!)} (SEC filing, ${esc(stamp(f.filed))})`,
        line: `${link(u.href, f.symbol + ' · SEC 8-K · ' + stamp(f.filed))}\n${esc(topic[0])}`,
      },
    ];
  });
}

// A filing reports a position at quarter end. An award identifies the recipient,
// never all of its suppliers. No present-tense inference from either source.
export function records(input: Inputs, ms: number, date: string) {
  const awards = input.awards.flatMap((a) => {
    const u = https(a.source_url);
    if (
      !u ||
      !/^(www\.)?usaspending\.gov$/.test(u.hostname) ||
      !u.pathname.startsWith('/award/') ||
      !inPast(a.award_date, ms, 180 * day) ||
      a.award_date > date ||
      !a.recipient ||
      !a.agency ||
      !a.amount_text ||
      !/^\$[\d,.]+[KMBT]?$/.test(a.amount_text) ||
      input.previous.has(u.href)
    )
      return [];
    return [
      {
        symbols: a.tickers ?? [],
        key: u.href,
        kind: 'award',
        at: a.award_date,
        line: `${link(u.href, 'US award · ' + stamp(a.award_date))}\n${esc(a.agency.slice(0, 55))} → ${esc(a.recipient.slice(0, 55))} · US${esc(a.amount_text)}`,
      },
    ];
  });
  const filings = input.filings.flatMap((f) => {
    const url = edgarFilingUrl(f.cik, f.accession);
    const firm = getInvestors().find((m) => m.id === f.manager_id)?.firm;
    if (
      !url ||
      !firm ||
      !/^13F-HR/.test(f.form) ||
      f.period_end > f.filing_date ||
      !inPast(f.filing_date, ms, 110 * day) ||
      !inPast(f.period_end, ms, 200 * day) ||
      !Array.isArray(f.positions)
    )
      return [];
    return f.positions.flatMap((p) => {
      if (
        !p.symbol ||
        !valid(p.symbol) ||
        !['new', 'increase', 'reduce'].includes(p.action) ||
        p.weight_pct == null ||
        !Number.isFinite(p.weight_pct) ||
        p.weight_pct < 0.1 ||
        p.weight_pct > 100
      )
        return [];
      const key = `${url}/${p.symbol}`;
      if (input.previous.has(key)) return [];
      const move = p.action === 'new' ? 'new position' : p.action === 'increase' ? 'increased position' : 'reduced position';
      return [
        {
          symbols: [p.symbol],
          key,
          kind: 'filing',
          at: f.filing_date,
          line: `${link(url, '13F · quarter ended ' + stamp(f.period_end))}\n${esc(firm.slice(0, 55))} · ${p.symbol} ${move}, ${p.weight_pct.toFixed(1)}% of reported shares by value`,
        },
      ];
    });
  });
  const reports = companyReports(input, ms);
  return [...reports, ...awards, ...filings].sort((a, b) => b.at.localeCompare(a.at));
}

export function watch(input: Inputs, ms: number, app: string, focus: Set<string>) {
  const recent = input.scans.filter((s) => inPast(s.candle_time, ms, 96 * hour));
  const last = recent
    .map((s) => s.candle_time)
    .sort()
    .at(-1);
  const selected = new Set<string>();
  const names = recent
    .flatMap((s) => {
      const low = s.raw_payload?.distance_from_60_period_low;
      const vol = s.raw_payload?.volume_ratio;
      const average = s.raw_payload?.price_vs_sma_20;
      if (
        s.candle_time !== last ||
        !valid(s.symbol) ||
        !['strong_setup', 'watchlist_setup'].includes(s.signal_status) ||
        low == null ||
        !Number.isFinite(low) ||
        low < 0 ||
        low > 5 ||
        selected.has(s.symbol)
      )
        return [];
      selected.add(s.symbol);
      const detail =
        vol != null && Number.isFinite(vol) && vol > 0
          ? `volume ${vol.toFixed(1)}×`
          : average != null && Number.isFinite(average)
            ? `${relative(average)} 20-bar average`
            : '';
      const theme = themes.find((t) => themeOf(s.symbol).includes(t.id))?.name;
      const rank = (focus.has(s.symbol) ? 10 : 0) + (theme ? 2 : 0) + Math.min(3, vol || 0) - low;
      const url = `${app}/tickers/${s.symbol}`;
      return [
        {
          symbol: s.symbol,
          rank,
          line: `${link(url, s.symbol)}${theme ? ' · ' + theme : ''} · ${low.toFixed(1)}% above low${detail ? ' · ' + detail : ''}`,
        },
      ];
    })
    .sort((a, b) => b.rank - a.rank)
    .slice(0, 3);
  const time =
    last &&
    new Date(last).toLocaleString('en-AU', {
      timeZone: SYDNEY,
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
  const note = names.length
    ? `Within 5% of the 60-bar low · US hourly bar ${time} Sydney`
    : time
      ? `No qualifying setups within 5% of the 60-bar low · US hourly bar ${time} Sydney`
      : 'No recent hourly scan available';
  const busy = recent.filter(
    (s) => s.candle_time === last && selected.has(s.symbol) && (s.raw_payload?.volume_ratio ?? 0) >= 2,
  ).length;
  const context = names.length ? `${selected.size} setups near lows · ${busy} at twice average volume or more` : '';
  return { names, note, context };
}

export function australianPair(input: Inputs, ms: number, app: string) {
  const prices = input.asx.filter(
    (q) =>
      q.valid &&
      q.source === 'EODHD · ASX' &&
      q.currency === 'AUD' &&
      q.price &&
      q.price > 0 &&
      q.previousClose &&
      q.previousClose > 0 &&
      q.sessionDate &&
      inPast(q.sessionDate, ms, 5 * day),
  );
  const nxt = prices.find((q) => q.symbol === 'NXT.AX');
  const gmg = prices.find((q) => q.symbol === 'GMG.AX');
  if (!nxt || !gmg || !nxt.sessionDate || nxt.sessionDate !== gmg.sessionDate || input.previous.has('ASX/' + nxt.sessionDate))
    return null;
  const pair = [nxt, gmg].map(
    (q) => link(app + '/tickers/' + q.symbol, q.symbol.split('.')[0]!) + ' ' + signed(100 * (q.price! / q.previousClose! - 1)),
  );
  return {
    key: 'ASX/' + nxt.sessionDate,
    line: `<b>ASX data centres</b> · ${pair.join(' · ')}\nEODHD · raw close vs prior · ${stamp(nxt.sessionDate)}`,
  };
}

