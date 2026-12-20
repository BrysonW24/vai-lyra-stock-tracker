/**
 * The three Sydney reads at their fullest: morning (8:00), midday (12:00, Monday to Friday) and
 * evening (18:00). Composed by code from what Lyra stores - the world board, the scan, the reader's
 * own holdings and watchlist, recorded market events, earnings and economic calendars, IPOs, awards,
 * filings and headlines. No model writes any of it.
 *
 * A section with nothing to say is left out. "Worth a look" comes first: why a name or theme stands
 * out today, with a link to where to look. It is a pointer, never a call - no read tells anyone to buy
 * or sell, and none names a target. Every message stays under MESSAGE_CHARS characters as Telegram
 * counts them (visible text in UTF-16 units; Telegram allows 4,096). A long morning goes as two
 * messages, split between the markets and the reader's own names, never inside a section.
 */
import { escapeHtml as esc } from '@/lib/notifications/telegram-templates';
import { dateWords, nextAbsRelease, nextRbaDecision } from '@/lib/economy/release-dates';
import type { InstrumentMove, RegionMoves, WorldSnapshot } from '@/lib/world/compute';
import { WORLD_INSTRUMENTS, type WorldRegion } from '@/lib/world/instruments';
import { regionHtml, regionParts, sessionLabel, techPulseHtml } from '@/lib/world/text';
import {
  articles,
  australianPair,
  breadth,
  day,
  hour,
  link,
  records,
  signed,
  themeOf,
  valid,
  watch,
  type Edition,
  type Inputs,
  type Scan,
  type Window,
} from './briefing-edition';

/** Telegram allows 4,096 characters a message; this leaves room for a counting difference. */
export const MESSAGE_CHARS = 3_800;

const TITLE: Record<Edition, string> = { morning: '☀️ Lyra morning read', noon: '🔎 Lyra midday', evening: '🌆 Lyra evening read' };
const REGIONS: Record<Edition, WorldRegion[]> = {
  morning: ['us', 'europe', 'asia', 'australia'],
  noon: ['asia', 'australia', 'us'],
  evening: ['asia', 'australia', 'europe', 'us'],
};
/** One headline index a market, for how Australia compares. */
const MARKETS = ['^AXJO', '^GSPC', '^STOXX', '^FTSE', '^GDAXI', '^N225', '^HSI', '^KS11', '000001.SS', '^TWII', '^NSEI'];
const BREAK = '\u0000break';

/** The characters Telegram counts: the text left once the tags are read, in UTF-16 units. */
export function visibleLength(html: string): number {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&').length;
}

const finite = (value: unknown): number | null => {
  const n = typeof value === 'string' ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};
const arrow = (n: number | null) => (n === null ? '▫️' : n > 0 ? '🔺' : n < 0 ? '🔻' : '➖');
const usDay = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * day).toISOString().slice(0, 10);
const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;
const STATUS: Record<string, string> = { strong_setup: 'a strong setup', watchlist_setup: 'a watch setup' };
const isSetup = (status: string | undefined) => Boolean(status && status in STATUS);

/** One scanned name's last session: its close against the close of the session before. */
interface NameDay {
  symbol: string;
  close: number | null;
  change: number | null;
  status: string;
  priorStatus: string | undefined;
  score: number | null;
  priorScore: number | null;
  low: number | null;
  volume: number | null;
}

interface Context {
  slot: Edition;
  date: string;
  ms: number;
  app: string;
  input: Inputs;
  world: WorldSnapshot | null;
  days: Map<string, NameDay>;
  session: string | null;
  holdings: string[];
  watched: Array<{ symbol: string; level: number | null }>;
  keys: string[];
  name: (symbol: string) => string;
  ticker: (symbol: string) => string;
}

function nameDays(scans: Scan[], prior: Scan[]): { days: Map<string, NameDay>; session: string | null } {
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
  return { days, session: last ? usDay(last) : null };
}

const boardMove = (world: WorldSnapshot | null, symbol: string) => world?.moves.find((m) => m.symbol === symbol) ?? null;

/** Headline indices on their region's day, the two the lead names first. */
function headlineIndices(region: RegionMoves | undefined): InstrumentMove[] {
  if (!region) return [];
  return regionParts(region).current.filter((m) => m.kind === 'index' && !m.tech && !m.smallCap && m.change1d !== null);
}

function direction(moves: InstrumentMove[]): string {
  const ups = moves.filter((m) => (m.change1d ?? 0) > 0.1).length;
  const downs = moves.filter((m) => (m.change1d ?? 0) < -0.1).length;
  return ups && downs ? 'mixed' : ups ? 'higher' : downs ? 'lower' : 'flat';
}

function lead(c: Context): string {
  const region = (id: WorldRegion) => c.world?.regions.find((r) => r.region === id);
  const chips = (moves: InstrumentMove[]) => moves.slice(0, 2).map((m) => `${esc(m.label)} ${signed(m.change1d!)}`).join(', ');
  const sentences: string[] = [];
  if (c.slot === 'morning') {
    const us = headlineIndices(region('us'));
    if (us.length) sentences.push(`Wall Street closed ${direction(us.slice(0, 2))}: ${chips(us)}.`);
    const mine = c.holdings.map((s) => c.days.get(s)?.change).filter((n): n is number => n !== null && n !== undefined);
    if (mine.length) {
      const up = mine.filter((n) => n > 0).length;
      sentences.push(`Your names: ${up} up, ${mine.length - up} down.`);
    }
  } else {
    const asia = headlineIndices(region('asia'));
    const trading = Boolean(region('asia')?.trading);
    if (asia.length) sentences.push(`Asia ${trading ? 'is trading' : 'closed'} ${direction(asia.slice(0, 2))}: ${chips(asia)}.`);
    const au = headlineIndices(region('australia'))[0];
    if (au) sentences.push(`Australia: ${esc(au.label)} ${signed(au.change1d!)}${region('australia')?.trading ? ' so far' : ''}.`);
  }
  return [`<b>${TITLE[c.slot]}</b> · ${esc(sessionLabel(c.date))}`, sentences.join(' ')].filter(Boolean).join('\n');
}

/** Why a name or theme stands out today, with where to look. A pointer, never a call. */
function worthALook(c: Context, tape: ReturnType<typeof breadth>): string {
  const picks: Array<{ rank: number; symbol: string; line: string }> = [];
  const add = (rank: number, symbol: string, why: string) => {
    const key = `look/${c.date}/${symbol}`;
    if (c.input.previous.has(key)) return;
    picks.push({ rank, symbol, line: why });
  };
  const yours = new Set(c.holdings);
  const watchedSet = new Set(c.watched.map((w) => w.symbol));
  const whose = (symbol: string) => (yours.has(symbol) ? ', yours' : watchedSet.has(symbol) ? ', on your watchlist' : '');
  const soon = (c.input.earnings ?? []).filter((e) => e.date >= c.date && e.date <= addDays(c.date, 7));

  for (const e of soon) {
    if (yours.has(e.symbol) || watchedSet.has(e.symbol)) add(90, e.symbol, `${c.ticker(e.symbol)}${whose(e.symbol)}: results ${esc(sessionLabel(e.date))}`);
  }
  for (const w of c.watched) {
    const close = c.days.get(w.symbol)?.close ?? null;
    if (w.level === null || close === null || w.level <= 0) continue;
    const gap = 100 * (close / w.level - 1);
    if (Math.abs(gap) <= 5) add(85, w.symbol, `${c.ticker(w.symbol)}: ${Math.abs(gap).toFixed(1)}% ${gap >= 0 ? 'above' : 'below'} the level you set, US$${w.level.toFixed(2)}`);
  }
  if (c.slot === 'morning') {
    for (const symbol of c.holdings) {
      const change = c.days.get(symbol)?.change;
      if (change !== null && change !== undefined && Math.abs(change) >= 3) {
        add(80 + Math.abs(change), symbol, `${c.ticker(symbol)}, yours: ${signed(change)} in the ${esc(sessionLabel(c.session))} session`);
      }
    }
    for (const d of c.days.values()) {
      if (d.status === 'strong_setup' && d.priorStatus && d.priorStatus !== 'strong_setup') {
        add(70 + (d.score ?? 0) / 10, d.symbol, [`${c.ticker(d.symbol)}${whose(d.symbol)}: a new strong setup${d.score !== null ? `, score ${Math.round(d.score)}` : ''}.`, 'A beaten-down name starting to turn.'].join(' '));
      }
    }
  }
  if (c.slot !== 'evening') {
    for (const d of c.days.values()) {
      if (isSetup(d.status) && d.low !== null && d.low >= 0 && d.low <= 3 && (d.volume ?? 0) >= 2) {
        add(60 + (d.volume ?? 0), d.symbol, `${c.ticker(d.symbol)}${whose(d.symbol)}: ${d.low.toFixed(1)}% above its 60-bar low, volume ${d.volume!.toFixed(1)}× its average`);
      }
    }
  }
  if (c.slot === 'evening' && c.world) {
    const local = c.world.moves.filter((m) => m.kind === 'stock' && (m.region === 'asia' || m.region === 'australia') && m.change1d !== null && Math.abs(m.change1d) >= 5);
    for (const m of local.sort((a, b) => Math.abs(b.change1d!) - Math.abs(a.change1d!)).slice(0, 2)) {
      add(55 + Math.abs(m.change1d!), m.symbol, `${esc(m.label)} (${esc(m.market)}): ${signed(m.change1d!)} on the day, the biggest move on Lyra's board in ${m.region === 'asia' ? 'Asia' : 'Australia'}`);
    }
  }
  const split = tape.find((t) => t.split && !c.input.previous.has(t.key));
  if (split) add(50, `theme/${split.id}`, `${link(`${c.app}/themes`, split.name)}: averaged ${signed(split.avg)} over five sessions, yet most of its names went the other way`);

  const seen = new Set<string>();
  const chosen = picks
    .sort((a, b) => b.rank - a.rank)
    .filter((p) => !seen.has(p.symbol) && Boolean(seen.add(p.symbol)))
    .slice(0, 3);
  if (!chosen.length) return '';
  c.keys.push(...chosen.map((p) => `look/${c.date}/${p.symbol}`));
  return [`🔍 <b>Worth a look</b>`, ...chosen.map((p) => `• ${p.line}`), `<i>Why each stands out today: a pointer, not a call.</i>`].join('\n');
}

function themesHtml(c: Context, tape: ReturnType<typeof breadth>): string {
  const list = (c.world?.themes ?? [])
    .filter((t) => t.avg5d !== null && t.count >= 3)
    .sort((a, b) => Math.abs(b.avg5d!) - Math.abs(a.avg5d!))
    .slice(0, 6);
  if (!list.length) return '';
  const chips = list.map((t) => `${esc(t.label)} ${signed(t.avg5d!)} (${t.down5d} of ${t.count} down)`);
  const lines = [`🧩 <b>Themes over five sessions</b>`, chips.slice(0, 3).join(' · ')];
  if (chips.length > 3) lines.push(chips.slice(3).join(' · '));
  const masked = tape.find((t) => t.split && !c.input.previous.has(t.key));
  if (masked) {
    c.keys.push(masked.key);
    lines.push(masked.line);
  }
  lines.push(link(`${c.app}/themes`, 'Explore themes'));
  return lines.join('\n');
}

function regionsHtml(c: Context, id: WorldRegion): string {
  const region = c.world?.regions.find((r) => r.region === id);
  if (!region || !region.moves.length) return '';
  // In Sydney's day Wall Street is shut: its close was in the morning read, so only futures are new.
  if (c.slot !== 'morning' && id === 'us') {
    const futures = region.moves.filter((m) => m.kind === 'future');
    const open = usOpen(c.ms);
    return futures.length ? `${regionHtml({ ...region, moves: futures })}${open ? `\nWall Street opens at ${open} Sydney.` : ''}` : '';
  }
  const html = regionHtml(region);
  if (c.slot === 'evening' && id === 'australia') {
    const pair = australianPair(c.input, c.ms, c.app);
    if (pair) {
      c.keys.push(pair.key);
      return `${html}\n${pair.line}`;
    }
  }
  return html;
}

/** The next 9:30am New York opening after `ms`, on Sydney's clock: "1:30am". Null across a weekend. */
export function usOpen(ms: number): string | null {
  for (const ahead of [0, 1]) {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      timeZoneName: 'shortOffset',
    }).formatToParts(ms + ahead * day);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    const offset = /GMT([+-]\d+)/.exec(get('timeZoneName'));
    if (!offset || ['Sat', 'Sun'].includes(get('weekday'))) continue;
    const at = Date.UTC(Number(get('year')), Number(get('month')) - 1, Number(get('day')), 9, 30) - Number(offset[1]) * hour;
    if (at <= ms) continue;
    return new Date(at).toLocaleTimeString('en-AU', { timeZone: 'Australia/Sydney', hour: 'numeric', minute: '2-digit' }).replace(/\s/g, '').toLowerCase();
  }
  return null;
}

function moversHtml(c: Context): string {
  const lines: string[] = [];
  if (c.slot === 'morning') {
    const moved = [...c.days.values()].filter((d): d is NameDay & { change: number } => d.change !== null);
    if (moved.length >= 5) {
      const sorted = [...moved].sort((a, b) => a.change - b.change);
      const median = sorted[Math.floor(sorted.length / 2)]!.change;
      const up = moved.filter((d) => d.change > 0).length;
      const chip = (d: NameDay & { change: number }) => `${link(`${c.app}/tickers/${d.symbol}`, d.symbol)} ${signed(d.change)}`;
      lines.push(`📊 <b>Lyra's ${moved.length} names</b> - ${esc(sessionLabel(c.session))} session`);
      lines.push(`${up} up · ${moved.length - up} down · median ${signed(median)}`);
      lines.push(`🚀 Biggest rises: ${sorted.slice(-3).reverse().filter((d) => d.change > 0).map(chip).join(' · ') || 'none'}`);
      lines.push(`🔻 Biggest falls: ${sorted.slice(0, 3).filter((d) => d.change < 0).map(chip).join(' · ') || 'none'}`);
    }
  }
  const regions: WorldRegion[] = c.slot === 'morning' ? ['us', 'europe'] : ['asia', 'australia'];
  const board = (c.world?.moves ?? [])
    .filter((m) => m.kind === 'stock' && regions.includes(m.region) && m.change1d !== null && !c.days.has(m.symbol))
    .sort((a, b) => Math.abs(b.change1d!) - Math.abs(a.change1d!))
    .slice(0, 4);
  if (board.length) {
    if (!lines.length) lines.push(`🚀 <b>Biggest movers</b>`);
    lines.push(`🌐 World board: ${board.map((m) => `${esc(m.label)} ${signed(m.change1d!)}`).join(' · ')}`);
  }
  return lines.join('\n');
}

function smallCapsHtml(c: Context): string {
  const rut = boardMove(c.world, '^RUT');
  const spx = boardMove(c.world, '^GSPC');
  if (!rut || rut.change20d === null || !spx || spx.change20d === null) return '';
  const gap = rut.change20d - spx.change20d;
  return [
    `🔬 <b>Small caps</b>`,
    `Russell 2000 ${rut.change1d !== null ? signed(rut.change1d) : 'n/a'} · 5 sessions ${rut.change5d !== null ? signed(rut.change5d) : 'n/a'} · 20 sessions ${signed(rut.change20d)}`,
    `Against the S&P 500 over 20 sessions (${signed(spx.change20d)}): small caps ${Math.abs(gap) < 0.5 ? 'level with' : gap > 0 ? `ahead by ${gap.toFixed(1)} points` : `behind by ${Math.abs(gap).toFixed(1)} points`}`,
    link(`${c.app}/small-caps`, 'Small companies Lyra follows'),
  ].join('\n');
}

function pennyHtml(c: Context): string {
  const cheap = [...c.days.values()].filter((d) => d.close !== null && d.close > 0 && d.close < 5).sort((a, b) => a.close! - b.close!);
  if (!cheap.length) return '';
  const lines = cheap.slice(0, 6).map((d) => `${link(`${c.app}/tickers/${d.symbol}`, d.symbol)} US$${d.close!.toFixed(2)}${d.change !== null ? ` (${signed(d.change)})` : ''}`);
  const more = cheap.length - lines.length;
  return [`🪙 <b>Under US$5</b> - names Lyra scans, ${esc(sessionLabel(c.session))} close`, lines.join(' · '), more > 0 ? `<i>and ${more} more.</i>` : ''].filter(Boolean).join('\n');
}

function australiaComparedHtml(c: Context): string {
  const markets = MARKETS.map((symbol) => boardMove(c.world, symbol)).filter((m): m is InstrumentMove & { change20d: number } => m !== null && m.change20d !== null);
  const asx = markets.find((m) => m.symbol === '^AXJO');
  if (!asx || markets.length < 5) return '';
  const ranked = [...markets].sort((a, b) => b.change20d - a.change20d);
  const place = ranked.indexOf(asx) + 1;
  const chip = (m: InstrumentMove & { change20d: number }) => `${esc(m.label)} ${signed(m.change20d)}`;
  const others = ranked.filter((m) => m !== asx);
  const aud = boardMove(c.world, 'AUDUSD=X');
  return [
    `🏁 <b>How Australia compares</b> - 20 sessions`,
    `ASX 200 ${signed(asx.change20d)}: ${ordinal(place)} of ${ranked.length} markets`,
    `Leading: ${others.slice(0, 3).map(chip).join(' · ')}`,
    `Lagging: ${others.slice(-2).map(chip).join(' · ')}`,
    aud && aud.change20d !== null ? `AUD/USD over 20 sessions: ${signed(aud.change20d)}` : '',
    link(`${c.app}/economy`, 'Australian economy'),
  ]
    .filter(Boolean)
    .join('\n');
}

function macroHtml(c: Context): string {
  const region = c.world?.regions.find((r) => r.region === 'macro');
  const html = region && region.moves.length ? regionHtml(region) : '';
  const mood = c.input.mood;
  const fear = finite(mood?.fear_greed);
  const line = c.slot === 'morning' && fear !== null ? `Mood: fear and greed ${Math.round(fear)}${mood?.label ? `, ${esc(mood.label)}` : ''}` : '';
  return [html, html ? line : ''].filter(Boolean).join('\n');
}

const SUBJECT_REGION: Record<string, string> = { us: 'US', europe: 'Europe', asia: 'Asia', australia: 'Australia' };

function eventSubject(c: Context, subject: string): string {
  const theme = /^theme:([a-z0-9-]+):([a-z]+)$/.exec(subject);
  if (theme) {
    const words = theme[1]!.replace(/-/g, ' ');
    return `${esc(words[0]!.toUpperCase() + words.slice(1))}, ${esc(SUBJECT_REGION[theme[2]!] ?? theme[2]!)}`;
  }
  const board = WORLD_INSTRUMENTS.find((i) => i.symbol === subject);
  if (board) return esc(board.label);
  return valid(subject) ? c.ticker(subject) : esc(subject);
}

function worthKnowingHtml(c: Context): string {
  const since = c.ms - 36 * hour;
  const events = (c.input.events ?? [])
    .filter((e) => e.kind !== 'scheduled' && finite(e.move_pct) !== null && !c.input.previous.has(`event/${e.id}`))
    .filter((e) => Date.parse(`${e.session_date}T23:59:00Z`) >= since - day)
    .sort((a, b) => Math.abs(finite(b.move_pct)!) - Math.abs(finite(a.move_pct)!))
    .slice(0, 4);
  if (!events.length) return '';
  c.keys.push(...events.map((e) => `event/${e.id}`));
  const lines = events.map((e) => {
    const move = Math.abs(finite(e.move_pct)!);
    const run = (e.thread_day ?? 1) >= 2 ? `, ${ordinal(e.thread_day!)} session running` : '';
    const when = esc(sessionLabel(e.session_date));
    if (e.kind === 'drawdown') return `• ${eventSubject(c, e.subject)}: ${move.toFixed(1)}% below its high (${when})`;
    return `• ${eventSubject(c, e.subject)}: ${e.direction === 'down' ? 'down' : 'up'} ${move.toFixed(1)}% (${when}${run})`;
  });
  return [`💡 <b>Worth knowing</b>`, ...lines].join('\n');
}

const statusWords = (d: NameDay | undefined) => (d ? (STATUS[d.status] ?? 'no setup') : '');
const scoreWords = (d: NameDay | undefined) =>
  d && d.score !== null ? (d.priorScore !== null && Math.round(d.priorScore) !== Math.round(d.score) ? `score ${Math.round(d.priorScore)} to ${Math.round(d.score)}` : `score ${Math.round(d.score)}`) : '';

function yourNamesHtml(c: Context): string {
  if (!c.holdings.length || c.slot === 'noon') return '';
  const earning = new Map((c.input.earnings ?? []).filter((e) => e.date >= c.date && e.date <= addDays(c.date, 14)).map((e) => [e.symbol, e.date]));
  const shown = c.holdings.slice(0, 10);
  const lines = shown.map((symbol) => {
    const d = c.days.get(symbol);
    const move = d?.change ?? boardMove(c.world, symbol)?.change1d ?? null;
    const results = earning.get(symbol);
    const facts = [
      move !== null ? signed(move) : 'not priced this time',
      scoreWords(d),
      d ? statusWords(d) : 'not in the scan',
      results ? `results ${esc(sessionLabel(results))}` : '',
    ].filter(Boolean);
    if (c.slot === 'evening') return `• ${c.name(symbol)}: last close ${facts.join(', ')}`;
    return `${arrow(move)} ${c.name(symbol)}\n${facts.join(' · ')}`;
  });
  const more = c.holdings.length - shown.length;
  return [c.slot === 'evening' ? `💼 <b>Your names before tonight</b>` : `💼 <b>Your names</b>`, ...lines, more > 0 ? `<i>and ${more} more in the app.</i>` : ''].filter(Boolean).join('\n');
}

function watchedHtml(c: Context): string {
  const yours = new Set(c.holdings);
  const list = c.watched.filter((w) => !yours.has(w.symbol)).slice(0, 8);
  if (!list.length) return '';
  const lines = list.map((w) => {
    const d = c.days.get(w.symbol);
    const close = d?.close ?? null;
    const level = w.level !== null && close !== null && w.level > 0 ? 100 * (close / w.level - 1) : null;
    const facts = [
      d?.change !== null && d?.change !== undefined ? signed(d.change) : '',
      level !== null ? `${Math.abs(level).toFixed(1)}% ${level >= 0 ? 'above' : 'below'} your level of US$${w.level!.toFixed(2)}` : scoreWords(d),
    ].filter(Boolean);
    return `${arrow(d?.change ?? null)} ${c.name(w.symbol)}${facts.length ? ` · ${facts.join(' · ')}` : ''}`;
  });
  return [`👀 <b>Names you watch</b>`, ...lines].join('\n');
}

function setupsHtml(c: Context): string {
  if (c.slot === 'noon') {
    const picks = watch(c.input, c.ms, c.app, new Set([...c.holdings, ...c.watched.map((w) => w.symbol)]));
    if (!picks.names.length) return '';
    return [`🎯 <b>Setups near their lows</b>`, picks.context, ...picks.names.map((n) => `• ${n.line}`), `<i>${[`${picks.note}.`, 'Near a low is where Lyra looks, not a call to act.'].join(' ')}</i>`].filter(Boolean).join('\n');
  }
  if (c.slot !== 'morning') return '';
  const all = [...c.days.values()];
  const fresh = all.filter((d) => d.status === 'strong_setup' && d.priorStatus !== undefined && d.priorStatus !== 'strong_setup').sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  const delta = (d: NameDay) => (d.score !== null && d.priorScore !== null ? d.score - d.priorScore : 0);
  const firming = all.filter((d) => isSetup(d.status) && delta(d) >= 5 && !fresh.includes(d)).sort((a, b) => delta(b) - delta(a));
  const fading = all.filter((d) => isSetup(d.priorStatus) && delta(d) <= -5).sort((a, b) => delta(a) - delta(b));
  const gone = all.filter((d) => isSetup(d.priorStatus) && !isSetup(d.status)).length;
  if (!fresh.length && !firming.length && !fading.length && !gone) return '';
  const short = (d: NameDay) => `${link(`${c.app}/tickers/${d.symbol}`, d.symbol)} ${Math.round(d.priorScore!)} to ${Math.round(d.score!)}`;
  return [
    `🎯 <b>Setups at the close</b> - ${all.length} names scanned`,
    ...fresh.slice(0, 3).map((d) => `⬆️ New strong: ${c.name(d.symbol)}${d.score !== null ? ` · score ${Math.round(d.score)}` : ''}`),
    firming.length ? `📈 Firming: ${firming.slice(0, 3).map(short).join(' · ')}` : '',
    fading.length ? `📉 Fading: ${fading.slice(0, 3).map(short).join(' · ')}` : '',
    gone ? `❌ No longer a setup: ${gone} name${gone === 1 ? '' : 's'}` : '',
    `<i>A strong setup is a beaten-down name starting to turn, not a forecast.</i>`,
  ]
    .filter(Boolean)
    .join('\n');
}

function dealsHtml(c: Context, record: ReturnType<typeof records>): { deals: string; awards: string } {
  const yours = new Set([...c.holdings, ...c.watched.map((w) => w.symbol)]);
  const rank = (r: (typeof record)[number]) => (r.symbols.some((s) => yours.has(s)) ? 10 : 0) + (r.kind === 'deal' ? 5 : 0) + (r.kind === 'results' ? 3 : 0);
  const take = c.slot === 'noon' ? 2 : 3;
  const deals = record.filter((r) => r.kind !== 'award').sort((a, b) => rank(b) - rank(a)).slice(0, take);
  const awards = record.filter((r) => r.kind === 'award').slice(0, c.slot === 'noon' ? 1 : 2);
  c.keys.push(...deals.map((r) => r.key), ...awards.map((r) => r.key));
  return {
    deals: deals.length ? [`💰 <b>Deals and investments</b>`, ...deals.map((r) => `• ${r.line}`)].join('\n') : '',
    awards: awards.length ? [`🏛️ <b>Government spending</b>`, ...awards.map((r) => `• ${r.line}`), link(`${c.app}/awards`, 'All recent awards')].join('\n') : '',
  };
}

function iposHtml(c: Context): string {
  const rows = (c.input.ipos ?? []).filter((r) => r.company_name && r.ipo_date && /^\d{4}-\d{2}-\d{2}$/.test(r.ipo_date));
  const ahead = rows.filter((r) => r.ipo_date! >= c.date && r.ipo_date! <= addDays(c.date, 14)).sort((a, b) => a.ipo_date!.localeCompare(b.ipo_date!));
  const listed = rows.filter((r) => r.ipo_date! < c.date && r.ipo_date! >= addDays(c.date, -7) && /priced|recent/i.test(r.status ?? ''));
  if (!ahead.length && !listed.length) return '';
  const line = (r: (typeof rows)[number]) => {
    const price = finite(r.offer_price);
    return `${esc(sessionLabel(r.ipo_date))}: ${esc(r.company_name.slice(0, 50))}${r.symbol && valid(r.symbol) ? ` (${esc(r.symbol)})` : ''}${r.exchange ? ` · ${esc(r.exchange.slice(0, 20))}` : ''}${price ? ` · US$${price.toFixed(2)}` : ''}`;
  };
  return [
    `🆕 <b>IPOs</b>`,
    ...ahead.slice(0, 4).map((r) => `• ${line(r)}${/unconfirmed|expected|filed/i.test(`${r.status}`) ? ', date not yet confirmed' : ''}`),
    ...(ahead.length ? [] : ['No listing dated in the next 14 days.']),
    ...listed.slice(0, 2).map((r) => `• Listed ${line(r)}`),
    link(`${c.app}/ipos`, 'IPO calendar'),
  ].join('\n');
}

function comingUpHtml(c: Context): string {
  const span = c.slot === 'morning' ? 14 : 7;
  const until = addDays(c.date, span);
  const yours = new Set(c.holdings);
  const watched = new Set(c.watched.map((w) => w.symbol));
  const followed = new Set((c.input.companies ?? []).map((r) => r.symbol));
  const items: Array<{ date: string; line: string; rank: number }> = [];
  const earnings = (c.input.earnings ?? []).filter((e) => e.date >= c.date && e.date <= until);
  for (const e of earnings) {
    if (yours.has(e.symbol) || watched.has(e.symbol)) {
      items.push({ date: e.date, rank: 3, line: `${c.ticker(e.symbol)} results, ${yours.has(e.symbol) ? 'yours' : 'on your watchlist'}${e.source ? ` · ${esc(e.source.split(' ')[0]!)} calendar` : ''}` });
    }
  }
  const others = new Map<string, number>();
  for (const e of earnings) if (followed.has(e.symbol) && !yours.has(e.symbol) && !watched.has(e.symbol)) others.set(e.date, (others.get(e.date) ?? 0) + 1);
  for (const [date, count] of [...others.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2)) {
    items.push({ date, rank: 1, line: `${count} compan${count === 1 ? 'y' : 'ies'} Lyra follows report` });
  }
  for (const e of c.input.calendar ?? []) {
    if (e.importance === 'high' && e.event_date >= c.date && e.event_date <= until && e.title) {
      items.push({ date: e.event_date.slice(0, 10), rank: 2, line: `${esc(e.title.slice(0, 70))}${e.source_name ? ` · ${esc(e.source_name.slice(0, 30))}` : ''}` });
    }
  }
  const rba = nextRbaDecision(c.date);
  if (rba && (c.slot === 'morning' || rba <= until)) items.push({ date: rba, rank: 2, line: 'RBA cash rate decision, 2:30pm · RBA' });
  for (const [release, words] of [['cpi', 'Australian inflation (CPI)'], ['labourForce', 'Australian jobs (Labour Force)']] as const) {
    const next = nextAbsRelease(release, c.date);
    if (next && next <= addDays(c.date, 30)) items.push({ date: next, rank: 2, line: `${words}, 11:30am · ABS` });
  }
  if (!items.length) return '';
  const max = c.slot === 'morning' ? 7 : 4;
  const chosen = items.sort((a, b) => a.date.localeCompare(b.date) || b.rank - a.rank).slice(0, max);
  const title = c.slot === 'morning' ? 'Coming up' : c.slot === 'noon' ? 'Tonight and next week' : 'Next few days';
  return [`🗓️ <b>${title}</b> (Sydney times)`, ...chosen.map((i) => `• ${esc(i.date > addDays(c.date, 60) ? dateWords(i.date) : sessionLabel(i.date))}: ${i.line}`), link(`${c.app}/calendar`, 'Full calendar')].join('\n');
}

function newsHtml(c: Context, news: ReturnType<typeof articles>): string {
  const mine = [...c.holdings, ...c.watched.map((w) => w.symbol)];
  const words = mine.flatMap((s) => [s, (c.input.companies ?? []).find((r) => r.symbol === s)?.company_name?.split(' ')[0] ?? '']).filter((w) => w.length >= 3);
  const about = (title: string) => words.some((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(title));
  const ranked = [...news].sort((a, b) => Number(about(b.title)) - Number(about(a.title)) || b.rank - a.rank);
  const picked: typeof news = [];
  for (const item of ranked) {
    if (picked.length >= (c.slot === 'noon' ? 2 : 3)) break;
    if (picked.some((p) => p.source === item.source && p.theme?.id === item.theme?.id && item.theme)) continue;
    picked.push(item);
  }
  if (!picked.length) return '';
  for (const item of picked) c.keys.push(item.title, item.key);
  return [c.slot === 'noon' ? `📰 <b>Since this morning</b>` : `📰 <b>In the news</b>`, ...picked.map((n) => `• ${n.line}`)].join('\n');
}

function footer(c: Context): string {
  const where = c.slot === 'noon' ? link(`${c.app}/radar`, 'Open Radar') : link(`${c.app}/today`, 'Open Lyra');
  return `🔗 ${where}\n<i>Times in Sydney · Research, not financial advice.</i>`;
}

/** Messages of at most MESSAGE_CHARS, split at the read's break and then between sections. */
function pack(sections: string[], continuation: (n: number, of: number) => string): string[] {
  const body = sections.filter((s) => s && s !== BREAK);
  if (visibleLength(body.join('\n\n')) <= MESSAGE_CHARS) return [body.join('\n\n')];
  const groups: string[][] = [[]];
  for (const s of sections) {
    if (s === BREAK) groups.push([]);
    else if (s) groups.at(-1)!.push(s);
  }
  const room = MESSAGE_CHARS - 60;
  const messages: string[][] = [];
  for (const group of groups.filter((g) => g.length)) {
    let current: string[] = [];
    for (const section of group) {
      if (visibleLength(section) > room) continue;
      if (current.length && visibleLength([...current, section].join('\n\n')) > room) {
        messages.push(current);
        current = [];
      }
      current.push(section);
    }
    if (current.length) messages.push(current);
  }
  return messages.map((m, i) => (i === 0 ? m : [continuation(i + 1, messages.length), ...m]).join('\n\n'));
}

export interface ComposedRead {
  label: string;
  /** Each a Telegram message, in order. */
  parts: string[];
  /** What was shown, so a later read does not repeat it. */
  keys: string[];
}

export function composeRead(window: Window, ms: number, raw: Inputs, app: string): ComposedRead | null {
  const muted = new Set(raw.mutedSymbols ?? []);
  const topics = new Set((raw.mutedThemes ?? []).map((t) => t.toLowerCase()));
  const allowed = (symbol: string) => !muted.has(symbol) && !themeOf(symbol).some((id) => topics.has(id));
  const world = raw.world ? { ...raw.world, moves: raw.world.moves.filter((m) => allowed(m.symbol)), regions: raw.world.regions.map((r) => ({ ...r, moves: r.moves.filter((m) => allowed(m.symbol)) })) } : null;
  const input: Inputs = {
    ...raw,
    world,
    asx: raw.asx.filter((q) => allowed(q.symbol)),
    scans: raw.scans.filter((s) => allowed(s.symbol)),
    events: (raw.events ?? []).filter((e) => !valid(e.subject) || allowed(e.subject)),
  };
  const { slot, date } = window;
  const { days, session } = nameDays(input.scans, input.prior ?? []);
  const companies = new Map((input.companies ?? []).map((r) => [r.symbol, r]));
  const holdings = [...new Set((input.holdings ?? []).filter((s) => valid(s) && allowed(s)))];
  const watched = (input.watched ?? []).filter((w) => valid(w.symbol) && allowed(w.symbol)).map((w) => ({ symbol: w.symbol, level: finite(w.target_price) }));
  const c: Context = {
    slot,
    date,
    ms,
    app,
    input,
    world,
    days,
    session,
    holdings,
    watched,
    keys: [],
    ticker: (symbol) => link(`${app}/tickers/${symbol}`, companies.get(symbol)?.company_name?.slice(0, 40) || symbol) + (companies.get(symbol)?.company_name ? ` (${esc(symbol)})` : ''),
    name: (symbol) => {
      const row = companies.get(symbol);
      const industry = row?.industry ? ` · ${esc(row.industry.toLowerCase().slice(0, 30))}` : '';
      return `${link(`${app}/tickers/${symbol}`, row?.company_name?.slice(0, 40) || symbol)}${row?.company_name ? ` (${esc(symbol)})` : ''}${industry}`;
    },
  };
  const tape = breadth(world?.moves ?? [], ms, slot).sort((a, b) => b.rank - a.rank);
  const news = articles(input, ms);
  const record = records(input, ms, date).filter((r) => r.symbols.every(allowed));
  const { deals, awards } = dealsHtml(c, record);

  const markets = REGIONS[slot].map((id) => regionsHtml(c, id));
  const sections =
    slot === 'morning'
      ? [
          lead(c),
          worthALook(c, tape),
          world ? techPulseHtml(world.techPulse) : '',
          themesHtml(c, tape),
          markets[0]!,
          moversHtml(c),
          smallCapsHtml(c),
          ...markets.slice(1),
          australiaComparedHtml(c),
          macroHtml(c),
          worthKnowingHtml(c),
          BREAK,
          yourNamesHtml(c),
          watchedHtml(c),
          setupsHtml(c),
          pennyHtml(c),
          deals,
          awards,
          iposHtml(c),
          comingUpHtml(c),
          newsHtml(c, news),
          footer(c),
        ]
      : slot === 'noon'
        ? [lead(c), worthALook(c, tape), ...markets, macroHtml(c), setupsHtml(c), deals, newsHtml(c, news), comingUpHtml(c), footer(c)]
        : [
            lead(c),
            worthALook(c, tape),
            world ? techPulseHtml(world.techPulse) : '',
            themesHtml(c, tape),
            markets[0]!,
            markets[1]!,
            moversHtml(c),
            australiaComparedHtml(c),
            ...markets.slice(2),
            macroHtml(c),
            worthKnowingHtml(c),
            BREAK,
            yourNamesHtml(c),
            deals,
            awards,
            iposHtml(c),
            comingUpHtml(c),
            newsHtml(c, news),
            footer(c),
          ];
  // Heading, worth a look and footer aside, a read needs something to say.
  const content = sections.slice(1, -1).filter((s) => s && s !== BREAK);
  if (content.length < 2) return null;
  const heading = `<b>${TITLE[slot]}</b> · ${esc(sessionLabel(date))}`;
  const parts = pack(sections, (n, of) => `${heading} · ${n} of ${of}`);
  return { label: TITLE[slot].replace(/^\S+\s/, ''), parts, keys: [...new Set(c.keys)] };
}
