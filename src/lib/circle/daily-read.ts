/**
 * The three Sydney reads: morning (8:00), midday (12:00, Monday to Friday) and evening (18:00). One
 * short message each, composed by code from what Lyra stores. No model writes any of it.
 * The 8:00 read for the "briefings only" account is the fuller one in morning-note.ts.
 *
 * The world pulse is the health check and comes first. In the morning the reader's own holdings come
 * straight under it, the first time a session's close is told: how many rose and fell, and the two that
 * moved most. What is new comes next. New means it reached
 * Lyra after the read before and was not sent before, so a later read never repeats an earlier one, and
 * a section with nothing to say is left out. When room is short, every section's first line comes
 * before the folded list of the other exchanges, which the Full read page shows in full.
 * A company's move comes with what Lyra holds about it from the last 24 hours, else "no news found". A
 * matched headline is often about something else the company did, so it is introduced as "In the news"
 * and never as the reason for the move. Everything that does not fit is on the Full read page. It describes and never advises.
 */
import { escapeHtml as esc, visibleText } from '@/lib/notifications/telegram-templates';
import { detectInjectionAttempt } from '@/lib/ai/guardrails/injection';
import { nextAbsRelease, nextRbaDecision } from '@/lib/economy/release-dates';
import { isTradingDayOn } from '@/lib/market-calendar';
import type { InstrumentMove, WorldSnapshot } from '@/lib/world/compute';
import { WORLD_INSTRUMENTS } from '@/lib/world/instruments';
import { sessionLabel } from '@/lib/world/text';
import { addDays, articles, companyReports, day, dollars, finite, hour, https, inPast, link, nameDays, ordinal, signed, themeOf, valid, type Edition, type Inputs, type NameDay, type Window } from './briefing-edition';
import { pulse, pulseSentence, type Pulse } from './pulse';
import { usSession, type CapMove, type ThemeRank } from './pulse-inputs';
import contract from '../../../contracts/world/instruments.json';

/**
 * What the holdings may add to a morning read whose sections already fill it: the heading, the count and
 * the largest move with its day.
 */
const OPENING_CHARS = 140;
/** The most a reader sees in each read. Telegram allows 4,096; these are about what a person reads. */
export const READ_CHARS: Record<Edition, number> = { morning: 1_500 + OPENING_CHARS, noon: 600, evening: 700 };

const TITLE: Record<Edition, string> = { morning: 'Lyra morning read', noon: 'Lyra midday', evening: 'Lyra evening read' };
const OWN = 'Your names';
/** What the reader's holdings did: the first section under the pulse. */
const HELD = 'Your holdings';
/** How many holdings the first section names: the ones that moved most. */
const HELD_NAMES = 2;
/** A holding leads from a 1% move: under that it did not move the reader's holdings much. */
const HELD_FLOOR = 1;
const FOOTER = '<i>Times in Sydney · Research, not advice</i>';
/** Room for a headline that explains itself without taking over the message. */
const HEADLINE_CHARS = 110;
/** How long before the read before a story may have been published and still be new, when it reached Lyra after that read. */
const LATE_STORY = 2 * hour;

/** The characters Telegram counts: the text left once the tags are read, in UTF-16 units. */
export function visibleLength(html: string): number {
  return visibleText(html).length;
}

const weekday = (session: string) => new Date(`${session}T12:00:00Z`).toLocaleDateString('en-AU', { weekday: 'long', timeZone: 'UTC' });
/** "Friday" for a session in the last six days, else its date: a bare weekday a week old would be read as this week's. */
const dayOf = (session: string, ms: number) => (ms - Date.parse(`${session}T12:00:00Z`) <= 6 * day ? weekday(session) : sessionLabel(session));
/** When a move is from. Nothing when the line above already gave that day, and "so far" only while its market is open. */
const moveDay = (session: string, ms: number, date: string, trading: boolean, said: string | null) =>
  trading ? (session === date ? ' so far today' : ` so far on ${esc(dayOf(session, ms))}`) : session === said ? '' : ` on ${esc(dayOf(session, ms))}`;

const BELLS = contract.markets as Record<string, { timezone: string; close: string }>;
const EXCHANGE = new Map(WORLD_INSTRUMENTS.map((i) => [i.symbol, i.exchange]));
/**
 * The closing bell of the move's exchange has rung on its session day. The board's copy can be ten
 * minutes old and a market can shut in that time, so a move the copy calls open is checked against the clock.
 */
export function bellRung(move: Pick<InstrumentMove, 'symbol' | 'session'>, ms: number): boolean {
  // A share that is not on the board is placed by its listing: no suffix is a US one, and .AX the ASX.
  const market = BELLS[EXCHANGE.get(move.symbol) ?? (move.symbol.endsWith('.AX') ? 'AU' : /^[A-Z][A-Z0-9-]*$/.test(move.symbol) ? 'US' : '')];
  if (!market) return false;
  const part = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: market.timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(ms))
      .map((p) => [p.type, p.value]),
  );
  const local = `${part.year}-${part.month}-${part.day}`;
  return local > move.session || (local === move.session && `${part.hour}:${part.minute}` >= market.close);
}
/** How far back a read looks for stories (briefing-edition.ts articles). "New since" never names a time before that. */
const LOOK_BACK = 30 * hour;
/** The read before this one, as its reader would call it: "this morning", "midday", "yesterday evening". Always within LOOK_BACK, so today or yesterday. */
function readBefore(last: number, date: string): string {
  const at = new Date(last);
  const on = at.toLocaleDateString('en-CA', { timeZone: 'Australia/Sydney' });
  const hourOf = Number(new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', hour: '2-digit', hourCycle: 'h23' }).formatToParts(at).find((p) => p.type === 'hour')?.value ?? 0);
  const part = hourOf < 11 ? 'morning' : hourOf < 15 ? 'midday' : 'evening';
  if (on !== date) return `yesterday ${part}`;
  return part === 'morning' ? 'this morning' : part === 'midday' ? 'midday' : 'earlier this evening';
}
/** Whole words of a long headline, marked as cut. */
const shorten = (text: string) => (text.length <= HEADLINE_CHARS ? text : `${text.slice(0, HEADLINE_CHARS - 3).replace(/\s+\S*$/, '').replace(/[\s,;:-]+$/, '')}...`);

/** One line of a read, with what it shows so that a later read does not show it again. */
interface Line {
  html: string;
  keys: string[];
  /** The company the line is about, when it is about one. */
  symbol?: string;
  /** The line up to its story, for when another line of the message already shows that story, or the whole line does not fit. */
  lead?: string;
  /** The keys that are the line's own and not its story's: what it keeps when it is cut to its lead. */
  own?: string[];
  /** Its place in the holdings section that opens the read, for a line that belongs there. */
  opens?: number;
  /** The line shows no story, only that another line does. */
  points?: true;
  /** Words added to the line once the read is laid out, so that they take no room from another section. */
  after?: string;
}
interface Section {
  head: string;
  /** Most worth reading first: the lines that do not fit are the last ones. */
  lines: Line[];
  /** Said under the lines whenever any of them is shown. */
  note?: string;
}
const line = (html: string, ...keys: string[]): Line => ({ html, keys });

interface Story {
  html: string;
  symbols: string[];
  at: string;
  /** When it reached Lyra: a story the news worker stored after it was published arrived then. */
  arrived: string;
  rank: number;
  source: string;
  keys: string[];
}

interface Context {
  slot: Edition;
  date: string;
  ms: number;
  /** When the read before this one went out: only what came after it is new. */
  since: number;
  app: string;
  input: Inputs;
  world: WorldSnapshot | null;
  pulse: Pulse | null;
  days: Map<string, NameDay>;
  session: string | null;
  holdings: string[];
  watched: Array<{ symbol: string; level: number | null }>;
  /** Every headline of the last 30 hours, sent before or not. */
  stories: Story[];
  ticker: (symbol: string, name?: string) => string;
}

const sent = (c: Context, item: { keys: string[] }) => item.keys.some((key) => c.input.previous.has(key));

/** A headline that names a company which moved. That it caused the move is not known, so it is not said. */
const inTheNews = (story: string) => ` · In the news: ${story}`;

/** What follows a company's move: the newest thing on file about it from the last 24 hours, or that there is none. */
function onFile(c: Context, symbol: string): Line {
  const story = c.stories.filter((s) => s.symbols.includes(symbol) && inPast(s.at, c.ms, day)).sort((a, b) => b.at.localeCompare(a.at))[0];
  if (story) return line(inTheNews(story.html), ...story.keys);
  const filing = companyReports({ reports: c.input.reports, previous: new Set() }, c.ms).find((r) => r.symbols.includes(symbol) && inPast(r.at, c.ms, 2 * day));
  return filing ? line(` · ${filing.short}`, filing.key) : line(': no news found');
}

/** What came in since the last read. `told` is what the other sections of this one already say. */
function newLines(c: Context, told: Line[]): Line[] {
  const toldKeys = new Set(told.flatMap((l) => l.keys));
  const toldNames = new Set(told.flatMap((l) => l.symbol ?? []));
  const fresh = (at: string | undefined) => !!at && Date.parse(at) > c.since && Date.parse(at) <= c.ms;
  // The news worker runs 80 minutes before each read. A story published in that gap is stored by the run after: new to the reader, though a little older than the last read.
  // One published hours earlier is not shown as new, however late it was stored.
  const reached = (s: Story) => fresh(s.at) || (fresh(s.arrived) && Date.parse(s.at) > c.since - LATE_STORY);
  const yours = new Set([...c.holdings, ...c.watched.map((w) => w.symbol)]);
  const items: Array<Line & { kind: string; rank: number }> = [];
  const add = (kind: string, rank: number, html: string, ...keys: string[]) => {
    if (!keys.some((key) => c.input.previous.has(key) || toldKeys.has(key))) items.push({ kind, rank, html, keys });
  };

  for (const s of c.stories) {
    if (reached(s)) add('story', 40 + s.rank + (s.symbols.some((symbol) => yours.has(symbol)) ? 20 : 0), s.html, ...s.keys);
  }
  for (const r of c.input.ipos ?? []) {
    if (!r.company_name || !r.ipo_date || r.ipo_date >= c.date || r.ipo_date < addDays(c.date, c.slot === 'morning' ? -7 : 0) || !/priced|recent/i.test(r.status ?? '')) continue;
    const price = finite(r.offer_price);
    const name = `${esc(r.company_name.slice(0, 50))}${r.symbol && valid(r.symbol) ? ` (${esc(r.symbol)})` : ''}`;
    add('listing', 50, `${name} listed on ${esc(sessionLabel(r.ipo_date))}${r.exchange ? `, ${esc(r.exchange.slice(0, 20))}` : ''}${price ? `, at US$${price.toFixed(2)}` : ''}`, `ipo/${r.symbol ?? r.company_name}`);
  }
  for (const e of c.input.events ?? []) {
    const move = finite(e.move_pct);
    if (move === null || e.kind === 'scheduled' || e.kind === 'drawdown' || !inPast(e.session_date, c.ms, 3 * day) || toldNames.has(e.subject)) continue;
    // A copy with no recorded time can only be placed by the morning read, which covers a whole day.
    if (c.slot !== 'morning' && !fresh(e.detected_at)) continue;
    const size = Math.abs(move);
    const change = `${e.direction === 'down' ? '-' : '+'}${size.toFixed(1)}% on ${weekday(e.session_date)}`;
    const run = (e.thread_day ?? 1) >= 2 ? `, ${ordinal(e.thread_day!)} session running` : '';
    const theme = /^theme:([a-z0-9-]+):([a-z]+)$/.exec(e.subject);
    const board = WORLD_INSTRUMENTS.find((i) => i.symbol === e.subject);
    if (theme) {
      const words = theme[1]!.replace(/-/g, ' ');
      const where = { us: 'US', europe: 'Europe', asia: 'Asia', australia: 'Australia' }[theme[2]!] ?? theme[2]!;
      add('move', 45 + size / 2, `${esc(words[0]!.toUpperCase() + words.slice(1))}, ${esc(where)}: ${change}${run}`, `event/${e.id}`);
    } else if (board?.kind === 'index') {
      // An index is in the pulse already.
      continue;
    } else if (valid(e.subject)) {
      const news = onFile(c, e.subject);
      if (sent(c, news)) continue;
      add('move', (news.keys.length ? 48 : 30) + size / 2, `${c.ticker(e.subject, board?.label)} ${change}${run}${news.html}`, `event/${e.id}`, ...news.keys);
    }
  }
  for (const r of companyReports(c.input, c.ms)) {
    if (inPast(r.at, c.ms, 3 * day) && !toldNames.has(r.symbols[0]!) && (c.slot === 'morning' || fresh(r.readAt))) add('filing', 35 + (yours.has(r.symbols[0] ?? '') ? 20 : 0), `${c.ticker(r.symbols[0]!)}: ${r.short}`, r.key);
  }

  // At most two of a kind before the others have had their turn, and never one story twice.
  const seen = new Set<string>();
  const unique = items.sort((a, b) => b.rank - a.rank).filter((item) => !item.keys.some((key) => seen.has(key)) && item.keys.every((key) => seen.add(key)));
  const count = new Map<string, number>();
  const turn = unique.map((item) => {
    const n = (count.get(item.kind) ?? 0) + 1;
    count.set(item.kind, n);
    return { item, late: n > 2 };
  });
  return [...turn.filter((t) => !t.late), ...turn.filter((t) => t.late)].map(({ item }) => line(`• ${item.html}`, ...item.keys));
}

/** Company moves, the ones in the news first. `session` is the day the read is about: a move from another day says so. */
function capLines(c: Context, moves: CapMove[] | null | undefined): Line[] {
  const lines = (moves ?? []).flatMap((m) => {
    if (!valid(m.symbol) || !Number.isFinite(m.changePct) || !inPast(m.session, c.ms, 5 * day)) return [];
    const key = `cap/${m.symbol}/${m.session}`;
    const news = m.news && inPast(m.news.at, c.ms, day) && !detectInjectionAttempt(m.news.text) ? m.news : null;
    const url = news?.url ? https(news.url) : null;
    const own = news ? null : onFile(c, m.symbol);
    const told = own ? own.keys : url ? [url.origin + url.pathname + url.search] : [];
    const text = news
      ? inTheNews(`${url ? link(url.href, shorten(news.text)) : esc(shorten(news.text))} (${esc(news.source.slice(0, 48))})`)
      : own!.keys.length || m.newsRead !== false ? own!.html : ': news could not be read';
    // The pulse's heading gives the day of its figures. A move from another day says its own, and so does every move when there is no pulse.
    const when = moveDay(m.session, c.ms, c.date, false, c.pulse?.session ?? null);
    const lead = `• ${c.ticker(m.symbol, m.name)} ${signed(m.changePct)}${when}`;
    return c.input.previous.has(key) ? [] : [{ html: `${lead}${text}`, keys: [key, ...told], symbol: m.symbol, lead, own: [key] }];
  });
  return [...lines.filter((l) => l.keys.length > 1), ...lines.filter((l) => l.keys.length === 1)];
}

function smallCapLines(c: Context): Line[] {
  const rut = c.world?.moves.find((m) => m.symbol === '^RUT');
  const index = rut && rut.change1d !== null ? [line(`Russell 2000 ${signed(rut.change1d)}${rut.change5d !== null ? `, week ${signed(rut.change5d)}` : ''}`)] : [];
  return [...index, ...capLines(c, c.input.smallCaps)];
}

function governmentLines(c: Context): Line[] {
  return (c.input.govContracts?.items ?? []).flatMap((g) => {
    const url = https(g.url);
    if (!url || !Number.isFinite(g.amountUsd) || g.amountUsd <= 0 || g.date > c.date || c.input.previous.has(`gov/${g.id}`)) return [];
    const who = g.symbol && valid(g.symbol) ? c.ticker(g.symbol, g.recipient) : esc(g.recipient.slice(0, 40));
    return [line(`• ${link(url.href, dollars(g.amountUsd))} to ${who}, ${esc(g.agency.slice(0, 40))}, ${esc(sessionLabel(g.date))}${g.purpose ? `: ${esc(shorten(g.purpose))}` : ''}`, `gov/${g.id}`)];
  });
}

/**
 * The themes by five-session average, at most three in one line, since most of them share companies.
 * A place in the order changes most days, so it is never news by itself: the average is always beside it.
 */
function themeLines(c: Context): Line[] {
  const ranks: ThemeRank[] =
    c.input.themeRanks ??
    (c.world?.themes ?? [])
      .flatMap((t) => (t.avg5d === null ? [] : [{ id: t.id, label: t.label, avg5d: t.avg5d, count: t.count, down5d: t.down5d, rank: 0, rankWeekAgo: null }]))
      .sort((a, b) => b.avg5d - a.avg5d)
      .map((t, i) => ({ ...t, rank: i + 1 }));
  const list = ranks.filter((t) => t.count >= 3 && Number.isFinite(t.avg5d)).sort((a, b) => a.rank - b.rank);
  // An average pulled up by one name says how many of the others fell.
  const arrival = (t: ThemeRank) => t.rank <= 5 && t.avg5d > 0 && t.rankWeekAgo !== null && t.rankWeekAgo > 5;
  const chip = (t: ThemeRank) => {
    const notes = [arrival(t) ? `was ${ordinal(t.rankWeekAgo!)} a week ago` : '', t.avg5d > 0 && t.down5d > t.count / 2 ? `${t.down5d} of ${t.count} fell` : ''].filter(Boolean);
    return `${esc(t.label)} ${signed(t.avg5d)}${notes.length ? ` (${notes.join(', ')})` : ''}`;
  };
  const rose = (list[0]?.avg5d ?? 0) > 0;
  const top = list.filter((t) => !rose || t.avg5d > 0).slice(0, 3);
  const down = list.filter((t) => t.avg5d < 0 && !top.includes(t)).at(-1);
  // The pulse is dated by the day most markets last traded; US shares can be a day behind it.
  const us = /^\d{4}-\d{2}-\d{2}$/.test(c.input.themesTo ?? '') ? c.input.themesTo! : usSession(c.world);
  const to = us && us !== c.pulse?.session ? ` (US shares to ${weekday(us)})` : '';
  return [
    ...(top.length ? [line(`${rose ? 'Up most' : 'Fell least'} over five sessions${to}: ${top.map(chip).join(', ')}`)] : []),
    ...(down ? [line(`Down most: ${chip(down)}`)] : []),
  ];
}

/**
 * Everything about the reader's own names, most worth reading first, and the lines of it that open the
 * read: how many of their holdings rose and fell in the session, then the two that moved most, each with
 * what is on file about it. An opening line is told at the top only, so nothing is said twice.
 */
function yourLines(c: Context): { all: Line[]; opening: Line[] } {
  const items: Array<{ rank: number; symbol: string; line: Line }> = [];
  const soon = new Map((c.input.earnings ?? []).filter((e) => e.date >= c.date && e.date <= addDays(c.date, 7)).map((e) => [e.symbol, e.date]));
  const mine = [...c.holdings, ...c.watched.map((w) => w.symbol).filter((s) => !c.holdings.includes(s))];
  const moved = c.holdings.flatMap((s) => c.days.get(s)?.change ?? []);
  const moves: Array<{ size: number; line: Line }> = [];
  for (const symbol of mine) {
    const due = soon.get(symbol);
    if (due) items.push({ rank: 90, symbol, line: line(`• ${c.ticker(symbol)} reports ${due === c.date ? 'today' : `on ${esc(sessionLabel(due))}`}`) });
    const scanned = c.days.get(symbol)?.change ?? null;
    const listed = scanned === null ? c.world?.moves.find((m) => m.symbol === symbol) : undefined;
    const change = scanned ?? listed?.change1d ?? null;
    if (change === null) continue;
    const held = c.holdings.includes(symbol);
    // A holding can lead the read from a 1% move. Any other move of the reader's names is told from 3% up.
    if (Math.abs(change) < (held ? HELD_FLOOR : 3)) continue;
    // A move carries its day: the last close is shown again on a weekend morning, and must not read as today's.
    const on = scanned !== null ? c.session : (listed?.session ?? null);
    // Whole or cut to its lead, the line says its own day. The section's first line gives a day too, but
    // that line can be dropped for room while this one is kept, so nothing here leans on it.
    const when = on === null ? '' : moveDay(on, c.ms, c.date, scanned === null && Boolean(listed?.trading), null);
    const news = onFile(c, symbol);
    const lead = `• ${c.ticker(symbol)} ${signed(change)}${when}`;
    const told = { ...line(`${lead}${news.html}`, ...news.keys), symbol, lead };
    // Only a holding the count below includes can lead, so the lines never disagree with the count above them.
    if (held && scanned !== null) moves.push({ size: Math.abs(change), line: told });
    if (Math.abs(change) >= 3) items.push({ rank: 60 + Math.abs(change), symbol, line: told });
  }
  for (const w of c.watched) {
    const close = c.days.get(w.symbol)?.close ?? null;
    if (w.level === null || close === null || w.level <= 0) continue;
    const gap = 100 * (close / w.level - 1);
    if (Math.abs(gap) <= 5) items.push({ rank: 80, symbol: w.symbol, line: line(`• ${c.ticker(w.symbol)} is ${Math.abs(gap).toFixed(1)}% ${gap >= 0 ? 'above' : 'below'} your level of US$${w.level.toFixed(2)}`) });
  }
  const up = moved.filter((n) => n > 0).length;
  const down = moved.filter((n) => n < 0).length;
  // The count is of the holdings the scan read. When that is not all of them it says so, as Home does.
  const part = moved.length < c.holdings.length ? `, from ${moved.length} of ${c.holdings.length} holdings` : '';
  const count = `${up} up and ${down} down${c.session ? ` on ${esc(dayOf(c.session, c.ms))}` : ''}`;
  // The holdings open the read once a session: the first read after it closes. On a weekend morning the
  // same close is not news a second time, so the count and the moves stay with the rest of the names.
  // With no holding up or down there is nothing that moved, and nothing to open with.
  const key = c.session && up + down > 0 ? `held/${c.session}` : null;
  const opens = key !== null && !c.input.previous.has(key);
  const counted: Line = { ...line(count, ...(opens ? [key] : [])), ...(part ? { after: part } : {}), ...(opens ? { opens: 0 } : {}) };
  const most = opens ? moves.sort((a, b) => b.size - a.size).slice(0, HELD_NAMES).map((m, i) => Object.assign(m.line, { opens: i + 1 })) : [];
  return { all: [...(moved.length ? [counted] : []), ...items.sort((a, b) => b.rank - a.rank).map((i) => i.line)], opening: opens ? [counted, ...most] : [] };
}

/** The next 9:30am New York opening within 16 hours of `ms`, on Sydney's clock: "1:30am". Null when it is shut. */
export function usOpen(ms: number): string | null {
  for (const ahead of [0, 1]) {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', timeZoneName: 'shortOffset' }).formatToParts(ms + ahead * day);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    const offset = /GMT([+-]\d+)/.exec(get('timeZoneName'));
    if (!offset || !isTradingDayOn(`${get('year')}-${get('month')}-${get('day')}`, 'US')) continue;
    const at = Date.UTC(Number(get('year')), Number(get('month')) - 1, Number(get('day')), 9, 30) - Number(offset[1]) * hour;
    if (at <= ms || at > ms + 16 * hour) continue;
    return new Date(at).toLocaleTimeString('en-AU', { timeZone: 'Australia/Sydney', hour: 'numeric', minute: '2-digit' }).replace(/\s/g, '').toLowerCase();
  }
  return null;
}

function tonightLines(c: Context): Line[] {
  const next = addDays(c.date, 1);
  const open = usOpen(c.ms);
  const futures = (c.world?.moves ?? []).filter((m) => m.kind === 'future' && m.change1d !== null && m.session >= c.date);
  const weekend = [0, 6].includes(new Date(`${c.date}T12:00:00Z`).getUTCDay());
  const wall = open
    ? `Wall Street opens at ${open}${futures.length ? `: ${futures.map((m) => `${esc(m.label)} ${signed(m.change1d!)}`).join(', ')}` : ''}`
    : weekend ? '' : 'Wall Street is shut tonight';
  const mine = new Set([...c.holdings, ...c.watched.map((w) => w.symbol)]);
  const reports = [...new Set((c.input.earnings ?? []).filter((e) => mine.has(e.symbol) && e.date === c.date).map((e) => e.symbol))];
  const events = (c.input.calendar ?? []).filter((e) => e.importance === 'high' && e.title && (e.event_date.slice(0, 10) === c.date || e.event_date.slice(0, 10) === next));
  const releases = [
    nextRbaDecision(next) === next ? 'RBA cash rate decision, 2:30pm tomorrow' : '',
    nextAbsRelease('cpi', next) === next ? 'Australian inflation, 11:30am tomorrow' : '',
    nextAbsRelease('labourForce', next) === next ? 'Australian jobs, 11:30am tomorrow' : '',
  ].filter(Boolean);
  return [
    ...(wall ? [line(`• ${wall}`)] : []),
    ...(reports.length ? [line(`• Results from ${reports.slice(0, 3).map((s) => c.ticker(s)).join(', ')}`)] : []),
    ...releases.map((words) => line(`• ${words}`)),
    ...events.map((e) => line(`• ${esc(shorten(e.title))}${e.event_date.slice(0, 10) === next ? ', tomorrow' : ''}`)),
  ];
}

/** The line with its story told elsewhere in the read. Which way it lies is known once every line is placed. */
const point = (l: Line): Line => ({ ...l, html: `${l.lead}: news below`, points: true });

const render = (section: Section, count: number) => [`<b>${section.head}</b>`, ...section.lines.slice(0, count).map((l) => l.html), ...(section.note ? [`<i>${esc(section.note)}</i>`] : [])].join('\n');

/**
 * The sections cut to fit: one line each in reading order, two for what is new and for the reader's own
 * names, then another round while there is room. A section whose first line does not fit is left out whole.
 * A story is written out once: a second line about it points to the first, or is dropped.
 * A company's line that does not fit is cut to the move alone before it is dropped.
 *
 * The folded list of the other exchanges comes after every section's first turn and before anyone's
 * second: on a busy day what is new is not crowded out by it. It is shown whole or not at all.
 *
 * `opens` is what the reader's holdings did. The read is laid out as if it did not open with them, then
 * those of its lines that were shown are lifted to the top, and the ones that found no room are added
 * there within OPENING_CHARS. A line's `after` words come out of that same room. So no section loses a word to the opening: on a full morning it is short.
 */
function fit(head: string, board: Pulse | null, sections: Section[], limit: number, opens: Line[] = [], previous: ReadonlySet<string> = new Set()): { html: string; keys: string[] } {
  const lines = sections.map((s) => ({ ...s, lines: [...s.lines] }));
  const taken = lines.map(() => 0);
  let rest = false;
  const opening: Line[] = [];
  const compose = (counts: number[], withRest = rest) =>
    [head, board ? `${board.html}${withRest && board.rest ? `\n${board.rest}` : ''}` : '', opening.length ? render({ head: HELD, lines: opening }, opening.length) : '', ...lines.flatMap((s, i) => (counts[i] ? [render(s, counts[i]!)] : [])), FOOTER].filter(Boolean).join('\n\n');
  const rounds = Math.max(0, ...lines.map((s) => s.lines.length));
  for (let round = 0; round < rounds + 1; round += 1) {
    lines.forEach((section, i) => {
      const upTo = round + (i === 0 || section.head === OWN ? 2 : 1);
      while (taken[i]! < upTo && taken[i]! < section.lines.length) {
        const candidate = section.lines[taken[i]!]!;
        const told = lines.findIndex((s, at) => s.lines.slice(0, taken[at]).some((l) => l.keys.some((key) => candidate.keys.includes(key))));
        if (told >= 0 && !candidate.lead) {
          section.lines.splice(taken[i]!, 1);
          continue;
        }
        if (told >= 0) section.lines[taken[i]!] = point(candidate);
        const next = taken.map((n, at) => (at === i ? n + 1 : n));
        if (visibleLength(compose(next)) <= limit) {
          taken[i] = next[i]!;
          continue;
        }
        const long = section.lines[taken[i]!]!;
        // Too long for the room left. A line with a lead (a company's move and, where no heading gives
        // it, its day) is tried once more as that lead alone, keeping only its own keys, so it is not
        // passed over for a later, shorter line of its section. Cut, it has no lead left, and a second
        // miss drops it. A line with no lead is dropped at once: the next may be shorter.
        if (long.lead && long.html !== long.lead) section.lines[taken[i]!] = { ...long, html: long.lead, keys: long.own ?? [], lead: undefined, points: undefined };
        else section.lines.splice(taken[i]!, 1);
      }
    });
    if (round === 0) rest = visibleLength(compose(taken, true)) <= limit;
  }
  // Said only now: the read above was laid out without these words.
  const whole = (l: Line): Line => (l.after ? { ...l, html: `${l.html}${l.after}`, after: undefined } : l);
  for (const section of lines) section.lines = section.lines.map(whole);
  const shown = () => [...opening, ...lines.flatMap((section, i) => section.lines.slice(0, taken[i]))];
  const sameStory = (one: Line, other: Line) => one.keys.some((key) => other.keys.includes(key));
  if (opens.length) {
    // Lifted to the top as they were laid out.
    lines.forEach((section, i) => {
      const kept = section.lines.slice(0, taken[i]);
      opening.push(...kept.filter((l) => l.opens !== undefined));
      section.lines = kept.filter((l) => l.opens === undefined);
      taken[i] = section.lines.length;
    });
    const fits = () => visibleLength(compose(taken)) <= limit + OPENING_CHARS;
    // The ones that found no room: the count and the moves first, then what is on file about each move.
    const missing = opens.filter((l) => !opening.some((one) => one.opens === l.opens)).map(whole);
    for (const l of missing) {
      opening.push(l.lead ? { ...l, html: l.lead, keys: l.own ?? [] } : l);
      if (!fits()) opening.pop();
    }
    for (const full of missing) {
      const at = opening.findIndex((l) => l.opens === full.opens);
      if (at < 0 || !full.lead || full.keys.some((key) => previous.has(key))) continue;
      const short = opening[at]!;
      opening[at] = shown().some((l) => sameStory(l, full)) ? point(full) : full;
      if (!fits()) opening[at] = short;
    }
    opening.sort((x, y) => x.opens! - y.opens!);
  }
  // Every line is in its place, so a line that points to a story can say which way.
  const placed = shown();
  const aim = (l: Line): Line => {
    const told = l.points ? placed.findIndex((o) => !o.points && sameStory(o, l)) : -1;
    return told >= 0 && told < placed.indexOf(l) ? { ...l, html: `${l.lead}: news above` } : l;
  };
  opening.splice(0, opening.length, ...opening.map(aim));
  for (const section of lines) section.lines = section.lines.map(aim);
  return { html: compose(taken), keys: placed.flatMap((l) => l.keys) };
}

export interface ComposedRead {
  label: string;
  /** One Telegram message. */
  html: string;
  /** What was shown, so a later read does not repeat it. */
  keys: string[];
}

/** What a read may show this reader: nothing they muted, and no market called open once its bell has rung. */
export function forReader(raw: Inputs, ms: number): { input: Inputs; world: WorldSnapshot | null; allowed: (symbol: string) => boolean } {
  const muted = new Set(raw.mutedSymbols ?? []);
  const topics = new Set((raw.mutedThemes ?? []).map((t) => t.toLowerCase()));
  const allowed = (symbol: string) => !muted.has(symbol) && !themeOf(symbol).some((id) => topics.has(id));
  // A market the board's copy calls open has shut once its bell has rung: its figures are then that day's.
  const world = raw.world ? { ...raw.world, moves: raw.world.moves.filter((m) => allowed(m.symbol)).map((m) => (m.trading && bellRung(m, ms) ? { ...m, trading: false } : m)) } : null;
  const input: Inputs = {
    ...raw,
    world,
    scans: raw.scans.filter((s) => allowed(s.symbol)),
    events: (raw.events ?? []).filter((e) => !valid(e.subject) || allowed(e.subject)),
    reports: raw.reports.filter((r) => allowed(r.symbol)),
    smallCaps: raw.smallCaps?.filter((m) => allowed(m.symbol)),
    largeCaps: raw.largeCaps?.filter((m) => allowed(m.symbol)),
    themeRanks: raw.themeRanks?.filter((t) => !topics.has(t.id)),
  };
  return { input, world, allowed };
}

export function composeRead(window: Window, ms: number, raw: Inputs, app: string): ComposedRead | null {
  const { input, world, allowed } = forReader(raw, ms);
  const { slot, date } = window;
  const { days, session } = nameDays(input.scans, input.prior ?? []);
  const companies = new Map((input.companies ?? []).map((r) => [r.symbol, r]));
  const holdings = [...new Set((input.holdings ?? []).filter((s) => valid(s) && allowed(s)))];
  const watched = (input.watched ?? []).filter((w) => valid(w.symbol) && allowed(w.symbol)).map((w) => ({ symbol: w.symbol, level: finite(w.target_price) }));
  const board = pulse(world?.moves ?? [], slot, date, ms);
  // The three Sydney reads follow each other on the clock: the midday one runs on weekdays only, so a weekend evening follows the morning.
  // A reader on two reads a day has no midday read, and their evening follows whichever read they last had.
  // A last read from before the stories it looks through (a Monday evening, after no read since Saturday) is not counted from: the read then says "this morning", which is what it checked.
  const last = slot === 'evening' && typeof input.lastRead === 'number' && input.lastRead < ms && ms - input.lastRead <= LOOK_BACK ? input.lastRead : null;
  const since = input.lastRead === undefined && slot === 'evening' && ![0, 6].includes(new Date(`${date}T12:00:00Z`).getUTCDay()) ? 'midday' : 'morning';
  const c: Context = {
    slot,
    date,
    ms,
    since: last ?? ms - (slot === 'morning' ? 30 : slot === 'noon' ? 4 : since === 'midday' ? 6 : 10) * hour,
    app,
    input,
    world,
    pulse: board,
    days,
    session,
    holdings,
    watched,
    stories: articles({ ...input, previous: new Set() }, ms)
      .filter((a) => a.symbols.every(allowed))
      .map((a) => ({ html: `${link(a.url, shorten(a.text))} (${esc(a.source)})`, symbols: a.symbols, at: a.at, arrived: a.arrived, rank: a.rank, source: a.source, keys: [a.title, a.key] })),
    ticker: (symbol, name) => link(`${app}/tickers/${symbol}`, (companies.get(symbol)?.company_name ?? name ?? symbol).slice(0, 40)),
  };

  const after = last !== null ? readBefore(last, date) : since === 'midday' ? 'midday' : 'this morning';
  // The first lines of the sections under it: "New today" does not say the same thing twice.
  const small = smallCapLines(c);
  const large = capLines(c, input.largeCaps);
  const yours = yourLines(c);
  const fresh = newLines(c, slot === 'morning' ? [small, large, yours.all].flatMap((lines) => lines.slice(0, 3)) : []).slice(0, slot === 'morning' ? 4 : 3);
  const sections: Section[] =
    slot === 'morning'
      ? [
          { head: 'New today', lines: fresh },
          { head: 'Small caps', lines: small },
          { head: 'Large caps', lines: large },
          { head: 'Government spending', lines: governmentLines(c), note: input.govContracts?.covers },
          { head: 'Themes on the move', lines: themeLines(c) },
          { head: OWN, lines: yours.all },
        ]
      : [
          { head: `New since ${after}`, lines: fresh },
          ...(slot === 'evening' ? [{ head: 'Tonight', lines: tonightLines(c) }] : []),
        ];
  // Without the board and without a line there is nothing to send, which is a fault, not a quiet day.
  if (!board && !world && !sections.some((s) => s.lines.length)) return null;
  const shut = world && !board && slot !== 'morning' ? (slot === 'noon' ? 'No exchange Lyra follows is trading now.' : 'No exchange Lyra follows traded today.') : '';
  // The board could not be read: name what is missing, since a short read otherwise looks like a quiet day.
  const has = (head: string) => sections.some((s) => s.head === head && s.lines.length);
  const missing = world ? [] : slot === 'morning' ? ['the world pulse', ...(has('Small caps') ? [] : ['small caps']), ...(has('Themes on the move') ? [] : ['themes'])] : ['the exchange table'];
  const unread = missing.length ? `World markets could not be read, so ${missing.length > 1 ? `${missing.slice(0, -1).join(', ')} and ${missing.at(-1)} are` : `${missing[0]} is`} missing.` : '';
  const words = [board ? pulseSentence(board, slot) : shut || unread, fresh.length ? '' : slot === 'morning' ? 'Nothing new since yesterday.' : `Nothing new since ${after}.`].filter(Boolean).join(' ');
  const { html, keys } = fit([`<b>${TITLE[slot]}</b> · ${esc(sessionLabel(date))}`, words].filter(Boolean).join('\n'), board, sections, READ_CHARS[slot] - (slot === 'morning' ? OPENING_CHARS : 0), slot === 'morning' ? yours.opening : [], input.previous);
  return { label: TITLE[slot], html, keys: [...new Set(keys)] };
}
