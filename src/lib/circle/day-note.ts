/**
 * The midday and evening reads in full, as drawn in midday-evening-before-after-2026-12-24.html: what is
 * trading or has closed today, then the reader's own names and what came in since the read before. The
 * morning's sections are in morning-note.ts, and the rules are the same. Composed by code from what Lyra
 * stores: no model writes any of it, and a figure that was not read is left out or said to be missing.
 *
 * "Now" is only said of a market that is open. Lyra holds each exchange's hours but no holiday list for Asia
 * or Europe, so an opening time there is given as the usual one. It describes and never advises.
 */
import { isTradingDayOn, nyParts } from '@/lib/market-calendar';
import { escapeHtml as esc } from '@/lib/notifications/telegram-templates';
import { dayChangeSince, type InstrumentMove, type WorldSnapshot } from '@/lib/world/compute';
import { WORLD_INSTRUMENTS } from '@/lib/world/instruments';
import { notableHtml, unfinishedWords } from '@/lib/world/text';
import { articles, companyReports, day, hour, inPast, link, stamp, type Edition } from './briefing-edition';
import { forReader, reachedSince, usOpen } from './daily-read';
import { againstLevel, arrow, bold, chip, clock, comingUp, DATA_CENTRES, dayLabel, dots, formatChange, gauge, gaugeAt, GAUGES, industryWords, inMessages, instant, label, level, levelGap, mostSession, price, readerNames, REGIONS, SETUP, TECH, TECH_NAMES, titled, type MorningInputs, type MorningNote, type Name, type Place, type Section, type Watched } from './morning-note';
import { pulse, pulseSentence } from './pulse';
import { usSession } from './pulse-inputs';
import contract from '../../../contracts/world/instruments.json';

type Slot = Exclude<Edition, 'morning'>;

const HOURS = contract.markets as Record<string, { timezone: string; open: string }>;
const EXCHANGE = new Map(WORLD_INSTRUMENTS.map((i) => [i.symbol, i.exchange]));
const place = (region: Place['region']) => REGIONS.find((r) => r.region === region)!;
/** The exchanges of Asia's main indices, in the order they open. */
const ASIA: Array<[exchange: string, name: string]> = [['JP', 'Japan'], ['KR', 'Korea'], ['TW', 'Taiwan'], ['HK', 'Hong Kong'], ['CN', 'Shanghai']];
/** A read goes out in the minutes after the hour, when a market that opens on the hour is not on the board yet. */
const JUST_OPENED = 15 * 60_000;

const weekend = (date: string) => [0, 6].includes(new Date(`${date}T12:00:00Z`).getUTCDay());
const listed = (items: string[]) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : (items[0] ?? ''));
const counted = (n: number) => ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'][n] ?? String(n);

/** When this exchange usually opens on this Sydney date. */
function opening(exchange: string, date: string): number {
  const { timezone, open } = HOURS[exchange]!;
  const [h, m] = open.split(':').map(Number);
  return instant(date, h! * 60 + m!, timezone);
}

/**
 * A market with no closing bell (futures, currencies, metals, a coin) is trading when its latest bar is from
 * the day it now is in New York, the last of them to change date.
 */
const live = (m: InstrumentMove, ms: number) => m.change1d !== null && ['future', 'fx', 'commodity', 'crypto'].includes(m.kind) && m.session >= nyParts(new Date(ms)).date;
/**
 * The day such a move is counted from, when it is not the last close. Futures and metals are dated by the day
 * in New York, where it is still the evening before at midday in Sydney: until that date changes, the
 * move takes in the whole US session that has just ended, which the reader would take for a new one.
 */
function countedFrom(m: InstrumentMove, us: string | null): string | null {
  const round = dayChangeSince(m);
  if (round) return round;
  return (m.kind === 'future' || m.kind === 'commodity') && us !== null && m.session <= us ? (m.priorSession ?? null) : null;
}

/** The technology shares and data centres a region names, from the moves that belong to this read. */
const shares = (moves: InstrumentMove[], text: (m: InstrumentMove) => string) => {
  const tech = moves.filter((m) => m.kind === 'stock' && !m.themeOnly).sort((a, b) => Math.abs(b.change1d!) - Math.abs(a.change1d!)).slice(0, TECH_NAMES);
  const centres = moves.filter((m) => DATA_CENTRES.includes(m.symbol));
  return [tech.length ? `Tech: ${dots(tech.map(text))}` : '', centres.length ? `Data centres: ${dots(centres.map(text))}` : ''];
};
const mainIndices = (world: WorldSnapshot, { region, lead }: Place) =>
  world.moves.filter((m) => m.region === region && m.change1d !== null && lead.includes(m.symbol)).sort((a, b) => lead.indexOf(a.symbol) - lead.indexOf(b.symbol));

/** What is open in a region now, by its main indices. */
function openNow(world: WorldSnapshot, at: Place, after = ''): Section | null {
  const open = world.moves.filter((m) => m.region === at.region && m.trading && m.change1d !== null);
  const lines = [dots(mainIndices(world, at).filter((m) => m.trading).map((m) => gauge(m, null, ''))), ...shares(open, (m) => chip(m, null, '')), after].filter(Boolean);
  return lines.length ? { head: `${at.emoji} ${bold(`${at.name} now`)}`, lines } : null;
}

/** A region that has traded today: its closes, then what is still open. Null when it has not. */
function closedToday(world: WorldSnapshot, at: Place, date: string): Section | null {
  const indices = mainIndices(world, at);
  if (!indices.some((m) => !m.trading && m.session === date)) return openNow(world, at);
  const today = world.moves.filter((m) => m.region === at.region && m.session === date && m.change1d !== null);
  return {
    head: `${at.emoji} ${bold(at.name)} - ${esc(dayLabel(date))} close`,
    lines: [dots(indices.filter((m) => !m.trading).map((m) => gauge(m, date))), dots(indices.filter((m) => m.trading).map((m) => gauge(m, date))), ...shares(today, (m) => chip(m, date))].filter(Boolean),
  };
}

/** "Taiwan opens at 12pm, Hong Kong and Shanghai at 12:30pm": the exchanges with nothing traded yet today. */
function stillToOpen(world: WorldSnapshot, date: string, ms: number): string {
  const times = new Map<string, string[]>();
  for (const [exchange, name] of ASIA) {
    const at = opening(exchange, date);
    if (at <= ms - JUST_OPENED || world.moves.some((m) => EXCHANGE.get(m.symbol) === exchange && (m.trading || m.session === date))) continue;
    times.set(clock(at), [...(times.get(clock(at)) ?? []), name]);
  }
  const said = [...times].map(([time, names], i) => `${listed(names)}${i === 0 ? ` ${names.length > 1 ? 'open' : 'opens'}` : ''} at ${time}`);
  return said.length ? `${said.join(', ')}, holidays aside.` : '';
}

/** Europe before it opens: its last close, and when it usually opens. */
function europeAhead(world: WorldSnapshot, date: string, ms: number): Section | null {
  const at = place('europe');
  const indices = mainIndices(world, at);
  const session = mostSession(indices);
  const opens = opening('DE', date);
  if (!session || opens <= ms - JUST_OPENED) return null;
  return { head: `${at.emoji} ${bold(at.name)} - ${esc(dayLabel(session))} close, usually opens at ${clock(opens)}`, lines: [dots(indices.map((m) => gauge(m, session)))] };
}

function america(world: WorldSnapshot | null, slot: Slot, date: string, ms: number): Section | null {
  if (weekend(date)) return null;
  const { emoji, name } = place('us');
  const opens = usOpen(ms);
  const wall = opens ? `Wall Street opens at ${opens}.` : 'Wall Street is shut tonight.';
  const futures = (world?.moves ?? []).filter((m) => m.kind === 'future' && live(m, ms));
  const from = futures[0] ? countedFrom(futures[0], usSession(world)) : null;
  const moves = futures.length ? `${dots(futures.map((m) => `${esc(m.label.replace(/ futures$/, ''))} ${formatChange(m.change1d, m.unit)}`))}${from ? `, since ${dayLabel(from)}` : ''}` : '';
  if (slot === 'noon') return { head: `${emoji} ${bold(moves ? 'US futures now' : name)}`, lines: [moves, wall].filter(Boolean) };
  return moves && opens
    ? { head: `${emoji} ${bold(`${name} tonight`)} - opens at ${opens}`, lines: [`Futures now: ${moves}`] }
    : { head: `${emoji} ${bold(`${name} tonight`)}`, lines: [moves && `Futures now: ${moves}`, wall].filter(Boolean) };
}

/** What trades round the clock, and by evening the last close of the two US gauges beside it. */
function macroNow(world: WorldSnapshot, slot: Slot, ms: number): Section | null {
  const us = usSession(world);
  const read = GAUGES.map((group) => group.flatMap((symbol) => world.moves.find((m) => m.symbol === symbol && m.change1d !== null) ?? []));
  const open = read.flat().filter((m) => live(m, ms));
  const working = open.some((m) => m.kind !== 'crypto');
  const lines = read.map((group) =>
    dots(
      group.flatMap((m) => {
        if (!open.includes(m)) return slot === 'evening' && working && (m.kind === 'volatility' || m.kind === 'rate') ? [gaugeAt(m, 'now', ms, unfinishedWords(m, new Date(ms)) === 'now')] : [];
        const from = countedFrom(m, us);
        return [`${label(m)} ${level(m)} (${formatChange(m.change1d, m.unit)}${from ? `, since ${dayLabel(from)}` : ''})`];
      }),
    ),
  ).filter(Boolean);
  return open.length ? { head: `🧭 ${bold('Macro now')}`, lines } : null;
}

/** The size of a day's average move that the five-session words stand for, by the square root of time. */
const DAY_WORDS = { selloff: -2.2, weak: -0.9, firm: 0.9, rally: 2.2 };
const FEWEST = 6;

function asiaTech(world: WorldSnapshot, date: string): Section | null {
  const read = world.moves.filter((m) => m.region === 'asia' && m.tech && m.session === date && m.change1d !== null).sort((a, b) => a.change1d! - b.change1d!);
  if (read.length < FEWEST) return null;
  const average = read.reduce((sum, m) => sum + m.change1d!, 0) / read.length;
  const [emoji, word] = TECH[average <= DAY_WORDS.selloff ? 'selloff' : average <= DAY_WORDS.weak ? 'weak' : average >= DAY_WORDS.rally ? 'rally' : average >= DAY_WORDS.firm ? 'firm' : 'steady'];
  const falls = read.filter((m) => m.change1d! < 0);
  const gains = read.filter((m) => m.change1d! > 0).reverse();
  const most = (mark: string, one: string, list: InstrumentMove[]) => (list.length ? `${mark} Biggest ${one}${list.length > 1 ? 's' : ''}: ${dots(list.slice(0, 3).map((m) => chip(m, date)))}` : '');
  return {
    head: `${emoji} ${bold(`Tech pulse, Asia: ${word}`)}`,
    lines: [`${falls.length} of ${read.length} tech names are down today (average ${formatChange(average)}).`, most('🔻', 'fall', falls), most('🔺', 'gain', gains)].filter(Boolean),
  };
}

/** "US$52.40 · +6.5% (Fri 18 Dec)": a move says today, or its own day. */
function pricedToday(n: Name, date: string): string {
  if (n.last === null) return 'no price read';
  const when = n.trading ? ` so far${n.session === date ? ' today' : ''}` : n.session === date ? ' today' : n.session ? ` (${dayLabel(n.session)})` : '';
  return dots([price(n.symbol, n.last), n.change !== null && `${formatChange(n.change)}${when}`]);
}
/** "score 71, a watch setup". How it changed was in the morning read. */
function standing({ scan }: Name): string {
  if (!scan) return '';
  const state = SETUP[scan.status] ? `a ${SETUP[scan.status]}` : 'no setup';
  return scan.score === null ? state : `score ${Math.round(scan.score)}, ${state}`;
}

export function composeDay(slot: Slot, date: string, ms: number, raw: Omit<MorningInputs, 'economy'>, app: string): MorningNote | null {
  const { input, world, allowed } = forReader(raw, ms);
  const { days, session, companies, held, watched, mine } = readerNames(input, world, allowed, raw.prices, ms);
  const called = (symbol: string) => companies.get(symbol)?.company_name ?? symbol;
  // The midday read runs on weekdays only, so a weekend evening follows the morning.
  const after = slot === 'evening' && !weekend(date) ? 'midday' : 'this morning';
  const since = ms - (slot === 'noon' ? 4 : after === 'midday' ? 6 : 10) * hour;

  // --- The markets ---
  const australia: Section | null | undefined =
    !weekend(date) && !isTradingDayOn(date, 'ASX')
      ? { head: `${place('australia').emoji} ${bold('Australia')}`, lines: ['The ASX is shut today.'] }
      : world && (slot === 'noon' ? openNow(world, place('australia')) : closedToday(world, place('australia'), date));
  const markets: Array<Section | null | undefined> =
    slot === 'noon'
      ? [world && openNow(world, place('asia'), stillToOpen(world, date, ms)), australia, america(world, slot, date, ms), world && macroNow(world, slot, ms)]
      : [
          world && asiaTech(world, date),
          world && closedToday(world, place('asia'), date),
          australia,
          world && !weekend(date) ? (closedToday(world, place('europe'), date) ?? europeAhead(world, date, ms)) : null,
          america(world, slot, date, ms),
          world && macroNow(world, slot, ms),
        ];

  // --- What came in since the read before ---
  const stories = articles(input, ms).filter((a) => a.symbols.every(allowed) && reachedSince(a, since, ms));
  const about = (a: { symbols: string[] }) => a.symbols.some((s) => mine.has(s));
  const news = [...stories.filter(about), ...stories.filter((a) => !about(a))].slice(0, 8);
  const filed = companyReports(input, ms)
    .filter((r) => inPast(r.at, ms, 3 * day) && r.readAt && Date.parse(r.readAt) > since && Date.parse(r.readAt) <= ms)
    .sort((a, b) => Number(about(b)) - Number(about(a)))
    .slice(0, 5);
  const inNews = new Set(news.flatMap((a) => a.symbols));

  // --- The reader's own names ---
  const soon = new Map((input.earnings ?? []).filter((e) => e.date >= date && Date.parse(e.date) - Date.parse(date) <= 7 * day).sort((a, b) => b.date.localeCompare(a.date)).map((e) => [e.symbol, e.date]));
  const line = (n: Name, state: string) => {
    const due = slot === 'evening' ? soon.get(n.symbol) : undefined;
    // The five sessions were in the morning read, and only a name that has traded since has new ones.
    const week = n.week !== null && n.session === date && `5 sessions ${formatChange(n.week)}`;
    return `${arrow(n.change)} ${dots([titled(n), industryWords(n.industry)])}\n${dots([pricedToday(n, date), week, state, due && `results ${due === date ? 'today' : dayLabel(due)}`, inNews.has(n.symbol) && 'new headline below'])}`;
  };
  const again = slot === 'noon' && usOpen(ms) && [...held, ...watched].some((n) => n.scan) ? ['US scores change again after Wall Street opens.'] : [];
  const watching = (n: Watched) => line(n, levelGap(n) === null ? standing(n) : againstLevel(n));

  const low = [...days.values()].filter((d) => allowed(d.symbol) && d.status in SETUP && d.low !== null && d.low >= 0 && d.low <= 5).sort((a, b) => a.low! - b.low!);
  const busy = low.filter((d) => d.volume !== null && d.volume >= 2).length;
  const noted = world ? notableHtml({ ...world, notable: (world.notable ?? []).filter((m) => allowed(m.symbol) && m.session === date && (m.region === 'asia' || m.region === 'australia')) }) : '';

  const yours: Array<Section | null> = [
    held.length ? { head: `💼 ${bold('Your names')}`, lines: [...held.map((n) => line(n, standing(n))), ...(watched.length ? [] : again)] } : null,
    watched.length ? { head: `👀 ${bold('Names you watch')}`, lines: [...watched.map(watching), ...again] } : null,
    slot === 'noon' && low.length && session
      ? {
          head: `🎯 ${bold('Setups near their lows')} - ${esc(dayLabel(session))} close`,
          lines: [
            `${low.length} ${low.length === 1 ? 'setup' : 'setups'} within 5% of the 60-bar low${busy ? ` · ${busy} at twice average volume or more` : ''}`,
            ...low.slice(0, 3).map((d) => {
              const company = companies.get(d.symbol)?.company_name;
              const name = `${company ? `${bold(company.slice(0, 40))} (${esc(d.symbol)})` : bold(d.symbol)}${mine.has(d.symbol) ? ', yours' : ''}`;
              return `• ${dots([name, d.close !== null && price(d.symbol, d.close), d.change !== null && formatChange(d.change), `${d.low!.toFixed(1)}% above the low`, d.volume !== null && d.volume > 0 && `volume ${d.volume.toFixed(1)}×`])}`;
            }),
            'Near a low is where Lyra looks, not a forecast.',
          ],
        }
      : null,
    slot === 'evening' && noted ? { head: `💡 ${noted.split('\n')[0]}`, lines: noted.split('\n').slice(1) } : null,
    news.length || filed.length
      ? {
          head: `📰 ${bold(`Since ${after}`)}`,
          lines: [
            ...news.map((a) => `• ${link(a.url, a.text)} - ${esc(a.source)}`),
            ...(stories.length > news.length ? [`• And ${stories.length - news.length} more`] : []),
            ...filed.map((r) => `• ${esc(called(r.symbols[0]!))} ${esc(r.said)}, ${esc(stamp(r.at))} · ${link(r.key, 'SEC filing')}`),
          ],
          keys: [...news.flatMap((a) => [a.title, a.key]), ...filed.map((r) => r.key)],
        }
      : null,
    comingUp(input, date, ms, mine, called, 5, slot === 'noon' ? 'nothing more on the calendars Lyra reads' : ''),
  ];

  const parts = [markets, yours].map((list) => list.filter((s): s is Section => Boolean(s && s.lines.length)));
  // Without the board and without anything on file there is nothing to send, which is a fault, not a quiet day.
  if (!world && !held.length && !watched.length && !days.size && !news.length) return null;

  const table = world ? pulse(world.moves, slot, date, ms) : null;
  const spx = slot === 'evening' ? world?.moves.find((m) => m.symbol === 'ES=F' && live(m, ms)) : undefined;
  const theirs = stories.filter((a) => a.symbols.some((s) => held.some((n) => n.symbol === s))).length;
  const fresh = stories.length
    ? `${counted(stories.length)} new ${stories.length === 1 ? 'headline' : 'headlines'} since ${after}${theirs ? `, ${theirs === stories.length ? (theirs === 1 ? '' : 'all ') : `${counted(theirs).toLowerCase()} `}on ${theirs === 1 ? 'a name' : 'names'} you hold` : ''}.`
    : filed.length
      ? ''
      : `Nothing new since ${after}.`;
  const intro = [
    table ? pulseSentence(table, slot) : world ? (slot === 'noon' ? 'No exchange Lyra follows is trading now.' : 'No exchange Lyra follows traded today.') : 'World markets could not be read, so their sections are missing.',
    spx ? `US futures are ${spx.change1d! > 0.1 ? 'higher' : spx.change1d! < -0.1 ? 'lower' : 'flat'}.` : '',
    slot === 'noon' || !stories.length ? fresh : '',
  ].filter(Boolean).join(' ');

  return slot === 'noon' ? inMessages('Lyra midday', '🔎', date, intro, parts, app) : inMessages('Lyra evening read', '🌆', date, intro, parts, app);
}
