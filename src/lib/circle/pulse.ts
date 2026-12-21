/**
 * The world pulse of a Telegram read: the exchanges by continent in one small table, every other one
 * folded under it. A health check, so it is short and always in the same place.
 *
 * An exchange that was shut keeps its last close with the day beside it, and one that is open says
 * "now": no figure passes for a day it does not belong to.
 */
import { escapeHtml as esc } from '@/lib/notifications/telegram-templates';
import type { InstrumentMove } from '@/lib/world/compute';
import { sessionLabel } from '@/lib/world/text';
import type { Edition } from './briefing-edition';

export type Continent = 'australia' | 'americas' | 'europe' | 'asia';

const CONTINENTS: Record<Continent, { label: string; lead: string[] }> = {
  australia: { label: 'Australia', lead: ['^AXJO', '^NZ50'] },
  americas: { label: 'Americas', lead: ['^GSPC', '^NDX', '^DJI'] },
  europe: { label: 'Europe', lead: ['^STOXX', '^FTSE', '^GDAXI', '^FCHI'] },
  asia: { label: 'Asia', lead: ['^N225', '^HSI', '^KS11', '^TWII', '000001.SS', '^STI', '^NSEI'] },
};
const ORDER = Object.keys(CONTINENTS) as Continent[];
/** A board region's continent; the gauges under "macro" have none. */
const OF_REGION: Record<string, Continent | undefined> = { australia: 'australia', us: 'americas', americas: 'americas', europe: 'europe', asia: 'asia' };
/** Names that would not fit the table's first column. */
const SHORT: Record<string, string> = {
  '^STOXX': 'STOXX 600',
  '^STOXX50E': 'Euro Stoxx',
  '000001.SS': 'Shanghai',
  '^SOX': 'US chips',
  '^AXIJ': 'ASX tech',
  '^STI': 'Singapore',
};

const NAME_WIDTH = 15;
const DAY_WIDTH = 7;
const WEEK_WIDTH = 8;
/** An older close than this would need more than a weekday to be told apart. */
const WEEKDAY_ENOUGH_MS = 6 * 86_400_000;

type Read = InstrumentMove & { change1d: number };
export interface PulseRow {
  continent: Continent;
  move: Read;
}

const shortName = (move: InstrumentMove) => SHORT[move.symbol] ?? move.label;
const percent = (n: number | null) => (n === null ? 'n/a' : `${n > 0 ? '+' : ''}${(Object.is(n, -0) ? 0 : n).toFixed(1)}%`);
const weekday = (session: string) => sessionLabel(session).slice(0, 3);

/** The exchanges on the board, each with its continent. Never a share, a fund or a future. */
function exchanges(moves: readonly InstrumentMove[]): PulseRow[] {
  return moves.flatMap((move) => {
    const continent = OF_REGION[move.region];
    return continent && move.kind === 'index' && move.change1d !== null ? [{ continent, move: move as Read }] : [];
  });
}

/** The session most of the closed exchanges last traded; a tie goes to the later one. */
function mainSession(rows: readonly PulseRow[]): string | null {
  const count = new Map<string, number>();
  for (const { move } of rows) if (!move.trading) count.set(move.session, (count.get(move.session) ?? 0) + 1);
  return [...count].sort(([a, n], [b, m]) => m - n || b.localeCompare(a))[0]?.[0] ?? null;
}

/** What the read shows: at midday what is trading, by evening what has traded since the morning. */
function shown(rows: PulseRow[], slot: Edition, date: string): PulseRow[] {
  if (slot === 'morning') return rows;
  const live = (row: PulseRow) => row.move.trading || (slot === 'evening' && row.move.session === date);
  const open = new Set(rows.filter(live).map((row) => row.continent));
  // A shut exchange keeps its place beside the open ones; a continent with none open was in the morning read.
  return rows.filter((row) => live(row) || (open.has(row.continent) && slot === 'evening') || (row.move.symbol === '^AXJO' && open.size > 0));
}

export interface Pulse {
  /** The two of each continent the table shows. */
  rows: PulseRow[];
  /** The day the undated figures belong to, or null when everything shown is trading now. */
  session: string | null;
  /** The heading and the table: always shown. */
  html: string;
  /** Every other exchange, folded. It has room only once each section has its first line; empty when there are none. */
  rest: string;
}

export function pulse(moves: readonly InstrumentMove[], slot: Edition, date: string, ms: number): Pulse | null {
  const all = shown(exchanges(moves), slot, date);
  const recent = all.filter((row) => row.move.trading || ms - Date.parse(`${row.move.session}T12:00:00Z`) <= WEEKDAY_ENOUGH_MS);
  const rows = ORDER.flatMap((continent) =>
    CONTINENTS[continent].lead.flatMap((symbol) => recent.find((row) => row.continent === continent && row.move.symbol === symbol) ?? []).slice(0, 2),
  );
  if (!rows.length) return null;
  // The evening is about today, so a close from before it is the one that carries its day.
  const session = slot === 'evening' ? date : mainSession(rows);
  const week = slot === 'morning';
  // Midday lists what is trading, so only a shut exchange needs a word there.
  const mark = (move: InstrumentMove, label: (session: string) => string) =>
    move.trading ? (slot === 'noon' ? '' : ' now') : slot !== 'noon' && move.session === session ? '' : ` ${label(move.session)}`;

  const line = (name: string, day: string, five: string) => `${name.padEnd(NAME_WIDTH)}${day.padStart(DAY_WIDTH)}${week ? five.padStart(WEEK_WIDTH) : ''}`;
  const table = week ? [line('', 'Day', 'Week')] : [];
  let last: Continent | null = null;
  for (const { continent, move } of rows) {
    if (continent !== last) table.push(CONTINENTS[continent].label);
    last = continent;
    const own = mark(move, weekday);
    table.push(line(` ${shortName(move).slice(0, NAME_WIDTH - 1 - own.length)}${own}`, percent(move.change1d), percent(move.change5d)));
  }

  const rest = all.filter((row) => !rows.includes(row) && !row.move.smallCap);
  const folded = ORDER.flatMap((continent) => {
    const names = rest.filter((row) => row.continent === continent);
    if (!names.length) return [];
    const marks = names.map(({ move }) => mark(move, (day) => `(${sessionLabel(day)})`));
    // Said once for the continent when its exchanges share it: "Europe (now): DAX -0.5%, CAC 40 +0.5%".
    const shared = marks[0] && marks.every((m) => m === marks[0]) ? marks[0].trim().replace(/^\((.*)\)$/, '$1') : '';
    const list = names.map(({ move }, i) => `${esc(shortName(move))} ${percent(move.change1d)}${shared ? '' : esc(marks[i]!)}`);
    return [`${CONTINENTS[continent].label}${shared ? ` (${esc(shared)})` : ''}: ${list.join(', ')}`];
  });

  const title = { morning: 'World pulse', noon: 'Trading now', evening: 'Markets today' }[slot];
  const when = slot !== 'noon' && session && session !== date ? `, ${sessionLabel(session)}` : '';
  return {
    rows,
    session,
    html: `<b>${title}</b>${esc(when)}\n<pre>${esc(table.join('\n'))}</pre>`,
    rest: folded.length ? `<blockquote expandable><b>All exchanges</b>\n${folded.join('\n')}</blockquote>` : '',
  };
}

/** "Wall Street and Europe closed higher, Asia lower." - in words, because the figures are in the table. */
export function pulseSentence({ rows, session }: Pulse, slot: Edition): string {
  const names: Record<Continent, string> = { australia: 'Australia', americas: 'Wall Street', europe: 'Europe', asia: 'Asia' };
  const order: Continent[] = slot === 'morning' ? ['americas', 'europe', 'asia', 'australia'] : ['australia', 'asia', 'europe', 'americas'];
  const closed = new Map<string, string[]>();
  const trading = new Map<string, string[]>();
  for (const continent of order) {
    // Only figures of the day the table is dated by, or of a market open now.
    // New Zealand sits with Australia in the table, and opens as the morning read goes out: it does not speak for it.
    const moves = rows.filter((row) => row.continent === continent && row.move.symbol !== '^NZ50' && (row.move.trading || (slot !== 'noon' && row.move.session === session))).map((row) => row.move);
    if (!moves.length) continue;
    const up = moves.some((move) => move.change1d > 0.1);
    const down = moves.some((move) => move.change1d < -0.1);
    const word = up && down ? 'mixed' : up ? 'higher' : down ? 'lower' : 'flat';
    const state = moves.some((move) => move.trading) ? trading : closed;
    state.set(word, [...(state.get(word) ?? []), names[continent]]);
  }
  const list = (items: string[]) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items[0]!);
  const say = (groups: Map<string, string[]>, verb: (many: boolean) => string, end: string) =>
    groups.size ? `${[...groups].map(([word, where], i) => `${list(where)}${i === 0 ? ` ${verb(where.length > 1)}` : ''} ${word}`).join(', ')}${end}.` : '';
  return [say(closed, () => 'closed', ''), say(trading, (many) => (many ? 'are' : 'is'), ' so far')].filter(Boolean).join(' ');
}
