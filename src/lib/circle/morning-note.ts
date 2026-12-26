/**
 * The morning read in full, as drawn in telegram-reads-full.html: the markets first, then the reader's own
 * names, the setups, what is coming up and the news. Composed by code from what Lyra stores. No model
 * writes any of it, and a figure that was not read is left out or said to be missing.
 *
 * A long morning is sent as two messages or more. A break falls between sections, and "Your names" opens
 * a message, so no figure is cut to make the read fit.
 *
 * Every price says its own day when that is not the day its heading gives. It describes and never advises.
 */
import type { EconomyIndicator } from '@/lib/economy/types';
import { nextAbsRelease, nextRbaDecision } from '@/lib/economy/release-dates';
import { detectInjectionAttempt } from '@/lib/ai/guardrails/injection';
import { escapeHtml as esc, visibleText } from '@/lib/notifications/telegram-templates';
import { SYDNEY } from '@/lib/notifications/briefing-mode';
import { SCORE_FROM_HOURLY, STRONG_LIST_UNTESTED } from '@/lib/score-words';
import { tradeCurrency } from '@/lib/symbols';
import { dayChangeSince, type InstrumentMove, type TechPulse, type WorldSnapshot } from '@/lib/world/compute';
import type { WorldRegion } from '@/lib/world/instruments';
import { fiveSessionsTo, pulseDays, pulseMoves } from '@/lib/world/pulse-days';
import { formatChange as signedChange, formatLevel, byTime, notableHtml, regionParts, sessionLabel as withComma, unfinishedWords } from '@/lib/world/text';
import { addDays, articles, companyReports, day, dollars, finite, https, inPast, link, nameDays, stamp, valid, type CalendarItem, type Inputs, type NameDay } from './briefing-edition';
import { bellRung, forReader } from './daily-read';
import { pulse, pulseSentence } from './pulse';
import { usSession, type CapMove } from './pulse-inputs';

/** The most a reader sees in one message. Telegram refuses one over 4,096, and the heading needs room for "2 of 2". */
export const NOTE_CHARS = 3_800;

export interface MorningInputs extends Inputs {
  /** The reader's names priced one by one from daily closes, by symbol. A name that is missing uses the scan's close. */
  prices?: ReadonlyMap<string, InstrumentMove>;
  /** The Australian figures. */
  economy?: readonly EconomyIndicator[];
}

export interface MorningNote {
  label: string;
  /** One Telegram message each, in order. */
  messages: string[];
  /** What each message shows, so that a later read does not show it again. */
  keys: string[][];
}

export interface Section {
  /** The heading, already HTML. */
  head: string;
  lines: string[];
  keys?: string[];
}

const TITLE = 'Lyra morning read';
const FOOTER = '<i>Research, not financial advice.</i>';
/** "+0.6%". A move that rounds to nothing has no sign. */
export const formatChange = (...move: Parameters<typeof signedChange>) => signedChange(...move).replace(/^[+-](?=0\.0+(%| pts)$)/, '');
/** 'Fri 18 Dec', as the drawing writes a day. */
export const dayLabel = (session: string | null) => withComma(session).replace(',', '');
export const arrow = (n: number | null) => (n === null || Math.abs(n) < 0.05 ? '➖' : n > 0 ? '🔺' : '🔻');
export const dots = (parts: Array<string | null | undefined | false>) => parts.filter(Boolean).join(' · ');
const rows = <T>(items: T[], size: number) => Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));
/** "AI software", "chip equipment": lower case, but for a word that is all capitals. */
export const industryWords = (industry: string | null | undefined) => (industry ? esc(industry.split(' ').map((w) => (/^[A-Z0-9&-]{2,}$/.test(w) ? w : w.toLowerCase())).join(' ')) : null);
export const bold = (text: string) => `<b>${esc(text)}</b>`;

/** "US$52.40". A market whose currency Lyra does not know gives the figure alone, never a dollar sign. */
export function price(symbol: string, value: number): string {
  const amount = value < 1 ? value.toPrecision(3) : value.toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const currency = tradeCurrency(symbol);
  return `${currency === 'USD' ? 'US$' : currency === 'AUD' ? 'A$' : ''}${amount}`;
}

const SHORT: Record<string, string> = { '^SOX': 'US chips', '^VIX': 'VIX', '^TNX': 'US 10-year yield', XLK: 'US tech sector', IGV: 'US software', KWEB: 'China internet', '000001.SS': 'Shanghai' };
export const label = (move: InstrumentMove) => esc(SHORT[move.symbol] ?? move.label);
/** The day a move is from, when its heading gives another, and "now" while its market is open. A heading that says "now" passes an empty `open`. */
const own = (move: InstrumentMove, against: string | null, open: string) => dots([dayChangeSince(move) && `since ${dayLabel(dayChangeSince(move))}`, move.trading ? open : against && move.session !== against && dayLabel(move.session)]);
/** A yen rate is a figure in the hundreds: two decimals, where a dollar rate has four. */
export const level = (move: InstrumentMove) => esc(move.kind === 'fx' && move.last >= 10 ? move.last.toFixed(2) : formatLevel(move));
/** "S&P 500 6,812 (+0.6%)": the figure and its move. */
export function gauge(move: InstrumentMove, against: string | null, open = 'now'): string {
  const when = own(move, against, open);
  return `${label(move)} ${level(move)} (${formatChange(move.change1d, move.unit)}${when ? `, ${esc(when)}` : ''})`;
}
/** The same for a gauge whose day has not finished: the time it last traded, unless that is `said` already. */
export function gaugeAt(move: InstrumentMove, against: string | null, ms: number, said = false): string {
  const going = unfinishedWords(move, new Date(ms));
  return going === null ? gauge(move, against) : gauge({ ...move, trading: true }, against, said ? '' : going);
}
/** "Kaito Precision -1.4%": a share on the board, by its move alone. */
export function chip(move: InstrumentMove, against: string | null, open = 'now'): string {
  const when = own(move, against, open);
  return `${label(move)} ${formatChange(move.change1d, move.unit)}${when ? ` (${esc(when)})` : ''}`;
}

export interface Place {
  region: WorldRegion;
  emoji: string;
  name: string;
  lead: string[];
}
export const REGIONS: Place[] = [
  { region: 'us', emoji: '🌎', name: 'United States', lead: ['^GSPC', '^NDX', '^DJI'] },
  { region: 'europe', emoji: '🌍', name: 'Europe', lead: ['^STOXX', '^GDAXI', '^FTSE', '^FCHI'] },
  { region: 'asia', emoji: '🌏', name: 'Asia', lead: ['^N225', '^HSI', '^KS11', '^TWII', '000001.SS'] },
  { region: 'australia', emoji: '🇦🇺', name: 'Australia', lead: ['^AXJO', '^AXIJ'] },
];
export const DATA_CENTRES = ['NXT.AX', 'GMG.AX'];
/** The technology shares a region names: the ones that moved most. */
export const TECH_NAMES = 4;

/** The day most of these moves are from. A tie goes to the later one. */
export function mostSession(moves: ReadonlyArray<{ session: string | null }>): string | null {
  const count = new Map<string, number>();
  for (const m of moves) if (m.session) count.set(m.session, (count.get(m.session) ?? 0) + 1);
  return [...count].sort(([a, n], [b, k]) => k - n || b.localeCompare(a))[0]?.[0] ?? null;
}

function region(world: WorldSnapshot, { region: id, emoji, name, lead }: Place): Section | null {
  const on = world.moves.filter((m) => m.region === id && m.change1d !== null);
  const board = on.filter((m) => !m.themeOnly);
  // The day most of its exchanges last traded, so that a market shut for a holiday carries its own date.
  const session = mostSession(board.filter((m) => m.kind === 'index'));
  if (!session) return null;
  const trading = board.some((m) => m.kind === 'index' && m.trading);
  const place = (m: InstrumentMove) => (lead.includes(m.symbol) ? lead.indexOf(m.symbol) : lead.length);
  const indices = board.filter((m) => (m.kind === 'index' || m.kind === 'fund') && !m.smallCap).sort((a, b) => place(a) - place(b));
  const first = indices.filter((m) => lead.includes(m.symbol));
  const others = indices.filter((m) => !lead.includes(m.symbol));
  const small = board.filter((m) => m.smallCap);
  const { futures } = regionParts({ region: id, label: name, session, trading, moves: board });
  // The scan covers US shares under its own heading. A region without one names its largest technology moves here.
  const tech = id === 'us' ? [] : board.filter((m) => m.kind === 'stock').sort((a, b) => Math.abs(b.change1d!) - Math.abs(a.change1d!)).slice(0, TECH_NAMES);
  const centres = on.filter((m) => DATA_CENTRES.includes(m.symbol));
  return {
    head: `${emoji} ${bold(name)} - ${esc(dayLabel(session))}${trading ? ', trading now' : ' close'}`,
    lines: [
      dots(first.map((m) => gauge(m, session))),
      small.map((m) => `Small caps: ${gauge(m, session)}${m.change5d !== null ? `, 5 sessions ${formatChange(m.change5d)}` : ''}`).join('\n'),
      dots(others.map((m) => chip(m, session))),
      tech.length ? `Tech: ${dots(tech.map((m) => chip(m, session)))}` : '',
      centres.length ? `Data centres: ${dots(centres.map((m) => chip(m, session)))}` : '',
      ...futures.map((f) => `${f.live ? 'Futures now' : `Futures, ${esc(dayLabel(f.session))}`}: ${dots(f.moves.map((m) => `${esc(m.label.replace(/ futures$/, ''))} ${formatChange(m.change1d, m.unit)}`))}`),
    ].filter(Boolean),
  };
}

/** The gauges in the drawing's order: fear and the cost of money, currencies, then what is dug up. */
export const GAUGES = [
  ['AUDUSD=X', 'JPY=X', 'EURUSD=X'],
  ['GC=F', 'CL=F', 'BTC-USD'],
  ['^VIX', '^TNX'],
];

function macro(world: WorldSnapshot, ms: number): Section | null {
  const read = GAUGES.map((group) => group.flatMap((symbol) => world.moves.find((m) => m.symbol === symbol && m.change1d !== null) ?? []));
  const session = mostSession(read.flat());
  if (!session) return null;
  // Gold, currencies and bitcoin trade on past the day in the heading, so they give the time of their price.
  const lines = read.flatMap((group) => byTime(group, new Date(ms)).map(({ lead, moves }) => `${esc(lead)}${dots(moves.map((m) => gaugeAt(m, session, ms, lead !== '')))}`));
  return { head: `🧭 ${bold('Macro')} - ${esc(dayLabel(session))}`, lines };
}

export const TECH: Record<Exclude<TechPulse['level'], 'unknown'>, [string, string]> = {
  selloff: ['⚠️', 'selling off'],
  weak: ['🔻', 'weak'],
  steady: ['➖', 'steady'],
  firm: ['🔺', 'firm'],
  rally: ['🔺', 'rallying'],
};

/** The Tech pulse part of the morning note. Exported so its words can be checked on their own. */
export function tech(world: WorldSnapshot, allowed: (symbol: string) => boolean): Section | null {
  const read = world.techPulse;
  if (!read?.level || read.level === 'unknown') return null;
  const [emoji, word] = TECH[read.level];
  // The day, or days, the five sessions end on, from the names the pulse counts. Where those days differ, each
  // fall and gain says its own; on one day they take the sentence's.
  const counted = pulseMoves(world);
  const over = fiveSessionsTo(counted, (session) => esc(dayLabel(session))) ?? 'five sessions';
  const mixed = pulseDays(counted).length > 1;
  const week = (list: InstrumentMove[], up: boolean) => dots(list.filter((m) => allowed(m.symbol) && m.change5d !== null && (up ? m.change5d > 0 : m.change5d < 0)).map((m) => `${label(m)} ${formatChange(m.change5d, m.unit)}${mixed ? ` (${esc(dayLabel(m.session))})` : ''}`));
  const falls = week(read.worst, false);
  const gains = week(read.best, true);
  return {
    head: `${emoji} ${bold(`Tech pulse: ${word}`)}`,
    lines: [
      `${read.down5d} of ${read.count} tech names and gauges are down over ${over} (average ${formatChange(read.avg5d)}).`,
      falls && `🔻 Biggest falls: ${falls}`,
      gains && `🔺 Biggest gains: ${gains}`,
    ].filter(Boolean),
  };
}

function themes(input: Inputs): Section | null {
  const list = (input.themeRanks ?? input.world?.themes ?? [])
    .flatMap((t) => (t.count >= 3 && t.avg5d !== null && Number.isFinite(t.avg5d) ? [{ label: t.label, avg5d: t.avg5d }] : []))
    .sort((a, b) => b.avg5d - a.avg5d);
  const to = input.themesTo ?? usSession(input.world);
  return list.length ? { head: `🧩 ${bold('Themes over five sessions')}${to ? `, US shares to ${esc(dayLabel(to))}` : ''}`, lines: rows(list, 3).map((group) => dots(group.map((t) => `${esc(t.label)} ${formatChange(t.avg5d)}`))) } : null;
}

/** Company moves, each with the headline that names it. That the headline caused the move is not known, so it is not said. */
function caps(input: Inputs, ms: number, head: string, moves: CapMove[] | null | undefined): Section | null {
  const shown = (moves ?? []).filter((m) => valid(m.symbol) && Number.isFinite(m.changePct) && inPast(m.session, ms, 5 * day) && !input.previous.has(`cap/${m.symbol}/${m.session}`)).slice(0, 5);
  const session = shown[0]?.session;
  if (!session) return null;
  return {
    head: `${head} - ${esc(dayLabel(session))}`,
    lines: shown.map((m) => {
      const news = m.news && inPast(m.news.at, ms, day) && !detectInjectionAttempt(m.news.text) ? m.news : null;
      const url = news?.url ? https(news.url) : null;
      const told = news ? `: ${url ? link(url.href, news.text) : esc(news.text)} - ${esc(news.source.slice(0, 48))}` : '';
      return `${arrow(m.changePct)} ${bold(m.name.slice(0, 40))} (${esc(m.symbol)}) ${formatChange(m.changePct)}${m.trading ? ' so far' : ''}${m.session !== session ? ` (${esc(dayLabel(m.session))})` : ''}${told}`;
    }),
    // The story beside a move is told here, so the news below does not tell it again.
    keys: shown.flatMap((m) => {
      const url = m.news?.url && inPast(m.news.at, ms, day) ? https(m.news.url) : null;
      return [`cap/${m.symbol}/${m.session}`, ...(url ? [url.origin + url.pathname + url.search] : [])];
    }),
  };
}

export const SETUP: Record<string, string> = { strong_setup: 'strong setup', watchlist_setup: 'watch setup' };

export interface Name {
  symbol: string;
  company: string | null;
  industry: string | null;
  last: number | null;
  change: number | null;
  week: number | null;
  session: string | null;
  trading: boolean;
  scan: NameDay | undefined;
}

/** "score 62 to 71, now a watch setup". A name outside the scan has no score, and says so. */
function scored({ symbol, scan }: Name): string {
  if (!scan) return symbol.includes('.') ? 'not scored: Lyra scores US names' : 'not in the scan';
  const now = SETUP[scan.status];
  const was = SETUP[scan.priorStatus ?? ''];
  // "Now" says that something changed, so it needs an earlier scan to have changed from.
  const changed = typeof scan.priorStatus === 'string' && now !== was;
  const state = now ? `${changed ? 'now a' : 'a'} ${now}` : was ? `no longer a ${was}` : 'no setup';
  if (scan.score === null) return state;
  const from = scan.priorScore !== null && Math.round(scan.priorScore) !== Math.round(scan.score) ? `${Math.round(scan.priorScore)} to ` : '';
  return `score ${from}${Math.round(scan.score)}, ${state}`;
}

export const titled = (n: Name) => (n.company ? `${bold(n.company.slice(0, 40))} (${esc(n.symbol)})` : bold(n.symbol));
/** "US$52.40 · -2.1%", with its day when the heading gives another. */
const priced = (n: Name, against: string | null) =>
  n.last === null ? 'no price read' : dots([price(n.symbol, n.last), n.change !== null && `${formatChange(n.change)}${n.trading ? ' so far' : ''}${n.session && n.session !== against ? ` (${dayLabel(n.session)})` : ''}`]);

/** A name the reader watches, and the level they set. */
export type Watched = Name & { level: number | null };
/** Percent from the level the reader set, or null when there is no level or no price. */
export const levelGap = (n: Watched) => (n.level !== null && n.level > 0 && n.last !== null ? 100 * (n.last / n.level - 1) : null);
export function againstLevel(n: Watched): string {
  const gap = levelGap(n);
  return gap === null ? '' : `${Math.abs(gap).toFixed(1)}% ${gap >= 0 ? 'above' : 'below'} the level you set, ${price(n.symbol, n.level!)}`;
}

/** The reader's own names, each with one price, and the scan they are scored from. */
export function readerNames(input: Inputs, world: WorldSnapshot | null, allowed: (symbol: string) => boolean, prices: MorningInputs['prices'], ms: number) {
  const { days, session } = nameDays(input.scans, input.prior ?? []);
  const companies = new Map((input.companies ?? []).map((c) => [c.symbol, c]));
  const name = (symbol: string): Name => {
    const read = prices?.get(symbol) ?? world?.moves.find((m) => m.symbol === symbol);
    const scan = days.get(symbol);
    const about = companies.get(symbol);
    const known = { symbol, company: about?.company_name ?? (read && read.label !== symbol ? read.label : null), industry: about?.industry ?? null, scan };
    // The price, the move and the day come from one source, so they always belong together.
    return read
      ? { ...known, last: read.last, change: read.change1d, week: read.change5d, session: read.session, trading: (read.trading && !bellRung(read, ms)) || unfinishedWords(read, new Date(ms)) !== null }
      : { ...known, last: scan?.close ?? null, change: scan?.change ?? null, week: null, session: scan ? session : null, trading: false };
  };
  const held = [...new Set((input.holdings ?? []).filter((s) => valid(s) && allowed(s)))].map(name);
  const watched: Watched[] = (input.watched ?? []).filter((w) => valid(w.symbol) && allowed(w.symbol) && !held.some((h) => h.symbol === w.symbol)).map((w) => ({ ...name(w.symbol), level: finite(w.target_price) }));
  return { days, session, companies, held, watched, mine: new Set([...held, ...watched].map((n) => n.symbol)) };
}

/** The instant a clock in this timezone shows these minutes past midnight, whatever the season. */
export function instant(date: string, minutes: number, timeZone: string): number {
  const wall = Date.parse(`${date}T00:00:00Z`) + minutes * 60_000;
  const shown = (at: number) => Date.parse(`${new Date(at).toLocaleString('sv-SE', { timeZone }).replace(' ', 'T')}Z`);
  const guess = wall - (shown(wall) - wall);
  return guess - (shown(guess) - wall);
}
export const clock = (ms: number) => new Date(ms).toLocaleTimeString('en-US', { timeZone: SYDNEY, hour: 'numeric', minute: '2-digit' }).replace(':00', '').replace(/\s/g, '').toLowerCase();

/**
 * One row of the stored calendar in Sydney's day and time. The worker writes the time into the title:
 * "RBA Board Minutes (11:30am Sydney)", "FOMC rate decision (2:00pm ET)", dated by the day in New York.
 * `at` is null when the row gives no time.
 */
export function calendarLine(row: CalendarItem): { on: string; at: number | null; text: string } {
  const on = row.event_date.slice(0, 10);
  const from = row.source_name?.replace(/^(RBA|Federal Reserve)\b.*/, '$1');
  const [whole, hour, minute, half, zone] = /\s*\((\d{1,2}):(\d{2})(am|pm) (Sydney|ET)\)$/.exec(row.title) ?? [];
  if (!whole) return { on, at: null, text: dots([esc(row.title), from && esc(from)]) };
  const title = esc(row.title.slice(0, -whole.length).replace(/^FOMC\b/, 'US Fed'));
  const minutes = ((Number(hour) % 12) + (half === 'pm' ? 12 : 0)) * 60 + Number(minute);
  if (zone === 'Sydney') return { on, at: instant(on, minutes, SYDNEY), text: dots([`${title}, ${hour}${minute === '00' ? '' : `:${minute}`}${half}`, from && esc(from)]) };
  const at = instant(on, minutes, 'America/New_York');
  return { on: new Date(at).toLocaleDateString('en-CA', { timeZone: SYDNEY }), at, text: dots([`${title}, ${clock(at)}`, from && esc(from)]) };
}

/** What is due, soonest first. What was due earlier today has happened, so it is left out. `none` is said of a day with nothing left on it. */
export function comingUp(input: Inputs, date: string, ms: number, own: Set<string>, name: (symbol: string) => string, most = 10, none = 'nothing on the calendars Lyra reads'): Section | null {
  const until = addDays(date, 14);
  const items: Array<{ on: string; rank: number; text: string }> = [];
  const reporting = new Map<string, string[]>();
  for (const e of input.earnings ?? []) if (e.date >= date && e.date <= until) reporting.set(e.date, [...new Set([...(reporting.get(e.date) ?? []), e.symbol])]);
  const followed = new Set([...(input.companies ?? []).map((c) => c.symbol), ...own]);
  for (const [on, symbols] of reporting) {
    const yours = symbols.filter((s) => own.has(s));
    const others = symbols.filter((s) => followed.has(s) && !own.has(s)).length;
    for (const s of yours) items.push({ on, rank: 0, text: `${esc(name(s))} results, yours` });
    if (others) items.push({ on, rank: 2, text: `${others}${yours.length ? ' other' : ''} ${others === 1 ? 'company' : 'companies'} Lyra follows ${others === 1 ? 'reports' : 'report'}${yours.length ? '' : ', none yours'}` });
  }
  const next = (find: (from: string) => string | null, minutes: number) => {
    const on = find(date);
    return on === date && instant(on, minutes, SYDNEY) <= ms ? find(addDays(date, 1)) : on;
  };
  const rba = next(nextRbaDecision, 14 * 60 + 30);
  for (const e of input.calendar ?? []) {
    if (e.importance === 'low' || !e.title) continue;
    const { on, at, text } = calendarLine(e);
    // The stored calendar has the RBA's decision too: it is told once, from the RBA's own schedule below.
    if (on < date || on > until || (at !== null && at <= ms) || (on === rba && /^RBA\b.*\bdecision\b/i.test(e.title))) continue;
    items.push({ on, rank: 1, text });
  }
  if (rba) items.push({ on: rba, rank: 1, text: 'RBA cash rate decision, 2:30pm · RBA' });
  for (const [release, text] of [['cpi', 'Australian inflation, 11:30am · ABS'], ['labourForce', 'Australian jobs, 11:30am · ABS']] as const) {
    const on = next((from) => nextAbsRelease(release, from), 11 * 60 + 30);
    if (on) items.push({ on, rank: 1, text });
  }
  const sorted = items.sort((a, b) => a.on.localeCompare(b.on) || a.rank - b.rank).slice(0, most);
  // Said even when it is nothing, because "what is due today" is a question the read answers. A calendar
  // that could not be read is not an empty one, and the list then says that something may be missing.
  const unread = input.calendarUnread || input.earningsUnread;
  const today = unread ? ['• A calendar could not be read, so something may be missing here'] : !none || sorted.some((i) => i.on === date) ? [] : [`• Today: ${none}`];
  return sorted.length || unread ? { head: `🗓️ ${bold('Coming up')}`, lines: [...today, ...sorted.map((i) => `• ${i.on === date ? bold('Today') : esc(dayLabel(i.on))}: ${i.text}`)] } : null;
}

/** "Nov" for 2026-11, "Sep quarter" for 2026-Q3. */
function shortPeriod(period: string): string {
  const [, year, quarter, month] = /^(\d{4})-(?:Q([1-4])|(\d{2}))$/.exec(period) ?? [];
  if (!year) return period;
  const name = new Date(Date.UTC(Number(year), (quarter ? Number(quarter) * 3 : Number(month)) - 1, 15)).toLocaleDateString('en-AU', { month: 'short', timeZone: 'UTC' }).slice(0, 3);
  return quarter ? `${name} quarter` : name;
}

function economy(indicators: readonly EconomyIndicator[] | undefined): Section | null {
  const read = (id: string, words: (value: string, period: string) => string) => {
    const one = (indicators ?? []).find((i) => i.id === id && i.provenance === 'live' && Number.isFinite(i.value));
    return one ? words(id === 'cashRate' ? one.value.toFixed(2) : one.value.toFixed(1), one.period ? ` (${shortPeriod(one.period)})` : '') : null;
  };
  const lines = [
    dots([read('cashRate', (v, p) => `Cash rate ${v}%${p}`), read('cpi', (v, p) => `inflation ${v}% a year${p}`)]),
    dots([read('unemployment', (v, p) => `Unemployment ${v}%${p}`), read('wages', (v, p) => `wages ${v}% a year${p}`)]),
  ].filter(Boolean);
  return lines.length ? { head: `📈 ${bold('Australian economy')}, latest figures`, lines } : null;
}

/** The sections in messages. A break falls between two sections, and inside one only when it is longer than a message by itself. */
function pack(parts: Section[][], intro: string): Array<Section[]> {
  const size = (sections: Section[]) => visibleText(sections.map(render).join('\n\n')).length;
  // The heading, the opening words, the line about the scores and the footer, whichever message they land in.
  const room = NOTE_CHARS - visibleText(intro).length - FOOTER.length - SCORE_FROM_HOURLY.length - STRONG_LIST_UNTESTED.length - 63;
  const all = parts.flat();
  if (size(all) <= room) return [all];
  return parts.flatMap((sections) => {
    const messages: Section[][] = [[]];
    for (const section of sections.flatMap((s) => split(s, room))) {
      if (messages.at(-1)!.length && size([...messages.at(-1)!, section]) > room) messages.push([]);
      messages.at(-1)!.push(section);
    }
    return messages.filter((m) => m.length);
  });
}
function split(section: Section, room: number): Section[] {
  const pieces: Section[] = [{ ...section, lines: [] }];
  for (const line of section.lines) {
    const next = { ...pieces.at(-1)!, lines: [...pieces.at(-1)!.lines, line] };
    if (visibleText(render(next)).length > room && pieces.at(-1)!.lines.length) pieces.push({ head: `${section.head}, continued`, lines: [line] });
    else pieces[pieces.length - 1] = next;
  }
  return pieces;
}
/** The sections as messages: the title and the opening words on the first, the link and the footer on the last. */
/** " · score 71", as scored(), standing() and the setup rows print it. Every one is the hourly scan's. */
const SCORED = / · score \d/;
/** "a strong setup", "Setups at the close": a pick by the score, said with or without its figure. */
const PICKED = /\bsetups?\b/i;

export function inMessages(name: string, emoji: string, date: string, intro: string, parts: Section[][], app: string): MorningNote {
  const messages = pack(parts, intro);
  const title = `${emoji} ${bold(name)} · ${esc(dayLabel(date))}`;
  const open = `🔗 ${link(`${app}/updates/read`, 'Open the full read')}\n${FOOTER}`;
  return {
    label: name,
    messages: messages.map((sections, i) =>
      [
        [messages.length > 1 && i > 0 ? `${title} · ${i + 1} of ${messages.length}` : title, i === 0 ? intro : ''].filter(Boolean).join('\n'),
        ...sections.map(render),
        ...aboutScores(sections),
        ...(i === messages.length - 1 ? [open] : []),
      ].join('\n\n'),
    ),
    keys: messages.map((sections) => sections.flatMap((s) => s.keys ?? [])),
  };
}
const render = (s: Section) => [s.head, ...s.lines].join('\n');
/** Once a message, in one paragraph: which prices its scores are from, and that a name picked by one is on a reading list. */
function aboutScores(sections: Section[]): string[] {
  const scored = sections.some((s) => s.lines.some((line) => SCORED.test(line)));
  const picked = sections.some((s) => PICKED.test(s.head) || s.lines.some((line) => PICKED.test(line)));
  const lines = [...(scored ? [SCORE_FROM_HOURLY] : []), ...(scored || picked ? [STRONG_LIST_UNTESTED] : [])];
  return lines.length ? [esc(lines.join('\n'))] : [];
}

export function composeMorning(date: string, ms: number, raw: MorningInputs, app: string): MorningNote | null {
  const { input, world, allowed } = forReader(raw, ms);
  const { days, session, companies, held, watched, mine } = readerNames(input, world, allowed, raw.prices, ms);

  // --- The markets ---
  const all = [...days.values()].filter((d) => d.change !== null).sort((a, b) => b.change! - a.change!) as Array<NameDay & { change: number }>;
  const mid = all.length ? (all[Math.floor((all.length - 1) / 2)]!.change + all[Math.ceil((all.length - 1) / 2)]!.change) / 2 : 0;
  const movers = (list: typeof all) => dots(list.map((d) => `${esc(d.symbol)} ${formatChange(d.change)}`));
  const up = all.filter((d) => d.change > 0);
  const down = all.filter((d) => d.change < 0);
  const scanned: Section | null =
    all.length >= 5 && session
      ? {
          head: `📊 ${bold(`Lyra's ${all.length} names`)} - ${esc(dayLabel(session))} session`,
          lines: [`${up.length} up · ${down.length} down · median ${formatChange(mid)}`, up.length ? `🚀 Led: ${movers(up.slice(0, 3))}` : '', down.length ? `🔻 Fell most: ${movers(down.slice(-3).reverse())}` : ''].filter(Boolean),
        }
      : null;
  const noted = world ? notableHtml({ ...world, notable: (world.notable ?? []).filter((m) => allowed(m.symbol)) }) : '';
  const [us, ...rest] = world ? REGIONS.map((r) => region(world, r)) : [];
  const markets: Array<Section | null | undefined> = [
    world && tech(world, allowed),
    themes(input),
    us,
    scanned,
    caps(input, ms, `🐣 ${bold('Small companies on the move')}`, input.smallCaps),
    caps(input, ms, `🏢 ${bold('Large companies on the move')}`, input.largeCaps),
    ...rest,
    world && macro(world, ms),
    noted ? { head: `💡 ${noted.split('\n')[0]}`, lines: noted.split('\n').slice(1) } : null,
  ];

  // --- The reader's own names ---
  const heldDay = mostSession(held);
  const watchedDay = mostSession(watched);
  const day1 = (on: string | null) => (on ? ` - ${esc(dayLabel(on))} close` : '');
  const near = watched.filter((n) => levelGap(n) !== null && Math.abs(levelGap(n)!) <= 5);

  const gained = (d: NameDay) => (d.score !== null && d.priorScore !== null ? d.score - d.priorScore : 0);
  const setups = [...days.values()].filter((d) => allowed(d.symbol));
  const is = (status: string | undefined) => Boolean(status && status in SETUP);
  const strong = setups.filter((d) => d.status === 'strong_setup').sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  const fresh = strong.filter((d) => d.priorStatus !== undefined && d.priorStatus !== 'strong_setup');
  const watch = setups.filter((d) => d.status === 'watchlist_setup');
  const firming = setups.filter((d) => is(d.status) && gained(d) >= 5 && !fresh.includes(d)).sort((a, b) => gained(b) - gained(a)).slice(0, 5);
  const fading = setups.filter((d) => is(d.priorStatus) && gained(d) <= -5).sort((a, b) => gained(a) - gained(b)).slice(0, 5);
  const gone = setups.filter((d) => is(d.priorStatus) && !is(d.status)).length;
  // A setup is told at the scan's own close, which its score was worked from.
  const at = (d: NameDay) => dots([d.close !== null && price(d.symbol, d.close), d.change !== null && formatChange(d.change)]);
  const row = (emoji: string, word: string, d: NameDay) => {
    const about = companies.get(d.symbol);
    return dots([`${emoji} ${word}: ${about?.company_name ? `${bold(about.company_name.slice(0, 40))} (${esc(d.symbol)})` : bold(d.symbol)}`, at(d), industryWords(about?.industry), d.score !== null && `score ${d.priorScore !== null && Math.round(d.priorScore) !== Math.round(d.score) ? `${Math.round(d.priorScore)} to ` : ''}${Math.round(d.score)}`]);
  };

  const told = new Set(markets.flatMap((s) => (s && s.keys) || []));
  const stories = articles(input, ms).filter((a) => a.symbols.every(allowed) && !told.has(a.key));
  const news = [...stories.filter((a) => a.symbols.some((s) => mine.has(s))), ...stories.filter((a) => !a.symbols.some((s) => mine.has(s)))].slice(0, 8);
  const filed = companyReports(input, ms)
    .sort((a, b) => Number(mine.has(b.symbols[0]!)) - Number(mine.has(a.symbols[0]!)) || b.at.localeCompare(a.at))
    .slice(0, 5);
  const listed = (input.ipos ?? [])
    .filter((r) => r.company_name && r.ipo_date && r.ipo_date >= addDays(date, -7) && r.ipo_date <= addDays(date, 14) && (r.ipo_date >= date || /priced|recent/i.test(r.status ?? '')) && !input.previous.has(`ipo/${r.symbol ?? r.company_name}`))
    .sort((a, b) => a.ipo_date!.localeCompare(b.ipo_date!))
    .slice(0, 6);
  const contracts = (input.govContracts?.items ?? []).filter((g) => https(g.url) && g.amountUsd > 0 && g.date <= date && !input.previous.has(`gov/${g.id}`));

  const yours: Array<Section | null> = [
    held.length ? { head: `💼 ${bold('Your names')}${day1(heldDay)}`, lines: held.map((n) => `${arrow(n.change)} ${dots([titled(n), industryWords(n.industry)])}\n${dots([priced(n, heldDay), n.week !== null && `5 sessions ${formatChange(n.week)}`, scored(n)])}`) } : null,
    watched.length ? { head: `👀 ${bold('Names you watch')}${day1(watchedDay)}`, lines: watched.map((n) => `${arrow(n.change)} ${dots([titled(n), industryWords(n.industry)])}\n${dots([priced(n, watchedDay), againstLevel(n), scored(n)])}`) } : null,
    setups.length && session
      ? {
          head: `🎯 ${bold('Setups at the close')} - ${setups.length} names scanned, ${esc(dayLabel(session))}`,
          lines: [
            `${strong.length} strong · ${watch.length} on watch`,
            ...fresh.slice(0, 5).map((d) => row('⬆️', 'New strong', d)),
            ...firming.map((d) => row('📈', 'Firming', d)),
            ...fading.map((d) => row('📉', 'Fading', d)),
            ...(gone ? [`❌ No longer a setup: ${gone} ${gone === 1 ? 'name' : 'names'}`] : []),
            'A strong setup is a beaten-down name starting to turn, not a forecast.',
          ],
        }
      : null,
    near.length ? { head: `✋ ${bold('Needs you')}`, lines: near.map((n) => `• ${esc(n.symbol)} is ${Math.abs(levelGap(n)!).toFixed(1)}% from the level you set.`) } : null,
    comingUp(input, date, ms, mine, (s) => companies.get(s)?.company_name ?? s),
    economy(raw.economy),
    filed.length ? { head: `📄 ${bold('Filings')}`, lines: filed.map((r) => `• ${esc(companies.get(r.symbols[0]!)?.company_name ?? r.symbols[0]!)} ${esc(r.said)}, ${esc(stamp(r.at))} · ${link(r.key, 'SEC filing')}`), keys: filed.map((r) => r.key) } : null,
    listed.length
      ? {
          head: `🆕 ${bold('IPOs')}`,
          lines: listed.map((r) => {
            const paid = finite(r.offer_price);
            return `• ${dots([`${esc(r.company_name.slice(0, 50))}${r.symbol && valid(r.symbol) ? ` (${esc(r.symbol)})` : ''}`, `${r.ipo_date! >= date ? 'due' : 'listed'} ${esc(dayLabel(r.ipo_date))}`, r.exchange && esc(r.exchange.slice(0, 20)), paid ? `US$${paid.toFixed(2)}` : null, r.ipo_date! >= date && /unconfirmed|expected|filed/i.test(r.status ?? '') && 'date not confirmed'])}`;
          }),
          keys: listed.filter((r) => r.ipo_date! < date).map((r) => `ipo/${r.symbol ?? r.company_name}`),
        }
      : null,
    contracts.length
      ? { head: `🏛️ ${bold('Government contracts')}`, lines: [...contracts.map((g) => `• ${esc(g.recipient.slice(0, 40))}: ${link(https(g.url)!.href, dollars(g.amountUsd))}, ${esc(g.agency.slice(0, 40))}, ${esc(dayLabel(g.date))}${g.purpose ? ` · ${esc(g.purpose)}` : ''}`), `<i>${esc(input.govContracts!.covers)}</i>`], keys: contracts.map((g) => `gov/${g.id}`) }
      : null,
    { head: `📰 ${bold('In the news')}`, lines: news.length ? news.map((a) => `• ${link(a.url, a.text)} - ${esc(a.source)}`) : ['Nothing new since yesterday.'], keys: news.flatMap((a) => [a.title, a.key]) },
  ];

  const parts = [markets, yours].map((list) => list.filter((s): s is Section => Boolean(s && s.lines.length)));
  // Without the board and without anything on file there is nothing to send, which is a fault, not a quiet day.
  if (!world && !parts[0]!.length && !held.length && !setups.length && !news.length) return null;

  const table = world ? pulse(world.moves, 'morning', date, ms) : null;
  const rose = held.filter((n) => n.change !== null && n.change > 0).length;
  const fell = held.filter((n) => n.change !== null && n.change < 0).length;
  const read = held.filter((n) => n.change !== null).length;
  const intro = [
    table ? pulseSentence(table, 'morning') : world ? '' : 'World markets could not be read, so their sections are missing.',
    read ? `Your holdings: ${rose} up and ${fell} down${read < held.length ? `, from ${read} of ${held.length}` : ''}.` : '',
  ].filter(Boolean).join(' ');

  return inMessages(TITLE, '☀️', date, intro, parts, app);
}
