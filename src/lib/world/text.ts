/**
 * The world snapshot in words - for a person (Telegram HTML) and for a model (the facts it is
 * grounded on). Both are written by code from the same snapshot, so the figure a reader sees and the
 * figure the model was given are the same characters: the prose guard checks a model's numbers
 * against exactly this text.
 *
 * Wording rules: a move is described, never interpreted ("down 9.1% over five sessions", not
 * "crashing"), the day a figure belongs to is always said, a market that is still trading says so,
 * and nothing here suggests what to do. A move from another day than its region's carries that day
 * beside its figures (Tokyo shut for a holiday while Seoul trades: "As of Fri 20 Nov: Nikkei 225
 * -1.4%"), and index futures, which trade through the night, stand on their own line under their own
 * date - never under the cash market's close.
 */
import { escapeHtml } from '@/lib/notifications/telegram-templates';
import { dayChangeSince, THRESHOLDS, type InstrumentMove, type MoveFlag, type RegionMoves, type TechPulse, type WorldSnapshot } from './compute';
import { BOARD_INSTRUMENTS, instrumentsMentioned, REGION_LABEL, REGION_ORDER, type WorldRegion } from './instruments';
import type { StoredSeries } from './stored';

const SIGN = (value: number) => (value > 0 ? '+' : value < 0 ? '-' : '');

/** "+1.2%", "-0.15 pts" (a yield), or "n/a". */
export function formatChange(value: number | null, unit: 'percent' | 'points' = 'percent'): string {
  if (value === null || !Number.isFinite(value)) return 'n/a';
  if (unit === 'points') return `${SIGN(value)}${Math.abs(value).toFixed(2)} pts`;
  return `${SIGN(value)}${Math.abs(value).toFixed(1)}%`;
}

/**
 * A price under 1: four significant figures, never fewer than two decimals - 0.50, 0.004, 0.0035.
 * Fixed cents would print a share trading at a fraction of a cent as 0.00, a price of nothing.
 */
function smallLevel(value: number): string {
  const places = Math.min(20, Math.max(2, 3 - Math.floor(Math.log10(value))));
  return value.toFixed(places).replace(/(\.\d{2,}?)0+$/, '$1');
}

/** A level as people read it: 59,662 for an index, 4.12% for a yield, 236.80 for a share, 0.004 for a share under a cent. */
export function formatLevel(move: Pick<InstrumentMove, 'last' | 'kind'>): string {
  if (move.kind === 'rate') return `${move.last.toFixed(2)}%`;
  if (move.kind === 'fx') return move.last.toFixed(4);
  if (move.last > 0 && move.last < 1) return smallLevel(move.last);
  const places = move.last >= 1000 ? 0 : 2;
  return move.last.toLocaleString('en-AU', { minimumFractionDigits: places, maximumFractionDigits: places });
}

const FLAG_WORDS: Record<Exclude<MoveFlag, 'correction' | 'bear_market'>, string> = {
  sharp_drop: 'a sharp fall on the day',
  sharp_rise: 'a sharp rise on the day',
  week_selloff: 'a sell-off week',
  week_rally: 'a rally week',
  three_month_high: 'at a three-month high',
  stress: 'volatility at a stressed level',
};

/**
 * A drawdown flag says the band that set it, and the bands differ by kind (THRESHOLDS in compute.ts):
 * 10% and 20% for an index, 20% and 35% for a share or a coin.
 */
function flagWords(move: InstrumentMove, flag: MoveFlag): string {
  const since = dayChangeSince(move);
  if (since && (flag === 'sharp_drop' || flag === 'sharp_rise')) return `a sharp ${flag === 'sharp_drop' ? 'fall' : 'rise'} ${sinceWords(since)}`;
  if (flag !== 'correction' && flag !== 'bear_market') return FLAG_WORDS[flag];
  const band = flag === 'correction' ? THRESHOLDS[move.kind].correction : THRESHOLDS[move.kind].bear;
  // Only a kind with a band can carry the flag; the words still say something true if one ever does not.
  return band === null ? 'well below its three-month high' : `more than ${band}% below its three-month high`;
}

/** "Tue 18 Nov" for a YYYY-MM-DD session. */
export function sessionLabel(session: string | null): string {
  if (!session) return 'latest session';
  const date = new Date(`${session}T12:00:00Z`);
  return Number.isNaN(date.getTime())
    ? session
    : date.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}

const sinceWords = (day: string) => `since the ${sessionLabel(day)} close`;

/** The period a move's first figure covers, in words: "on the day", or the close it is really measured from. */
export function dayPeriod(move: InstrumentMove): string {
  const since = dayChangeSince(move);
  return since ? sinceWords(since) : 'on the day';
}

/** The same for a facts line: "day +1.0%", or "since the 2026-12-05 close +9.6%". */
export function dayFact(move: InstrumentMove): string {
  const since = dayChangeSince(move);
  return `${since ? `since the ${since} close` : 'day'} ${formatChange(move.change1d, move.unit)}`;
}

/** The first figure of a Telegram chip or gauge, which says its start when it is not the day before. */
function dayFigure(move: InstrumentMove): string {
  const since = dayChangeSince(move);
  return `${formatChange(move.change1d, move.unit)}${since ? ` ${escapeHtml(sinceWords(since))}` : ''}`;
}

export const PULSE_WORDS: Record<TechPulse['level'], string> = {
  selloff: 'a technology sell-off',
  weak: 'technology under pressure',
  steady: 'technology steady',
  firm: 'technology firm',
  rally: 'a technology rally',
  unknown: 'not enough technology names read to say',
};

/** The day a move's figures belong to when it is not `against`, the day its line is dated by - else null. */
function ownDay(move: InstrumentMove, against: string | null | undefined): string | null {
  return against && move.session !== against ? move.session : null;
}

/** The day a snapshot's move is dated by: its region's, from the snapshot, else what the move carries. */
function regionDayOf(snapshot: WorldSnapshot, move: InstrumentMove): string | null {
  return snapshot.regions.find((region) => region.region === move.region)?.session ?? move.regionSession ?? null;
}

/** A region's moves as its lines print them. */
export interface RegionParts {
  /** On the region's day - or a later one, and each of those carries its own date. */
  current: InstrumentMove[];
  /**
   * From an earlier session than the region's day (a market shut for a holiday), newest first. Their
   * day move is that session's, so it is printed under that session's date, never as the region's day.
   */
  earlier: Array<{ session: string; moves: InstrumentMove[] }>;
  /**
   * Index futures, apart from the cash market, newest session first. `live` when they are already
   * trading the next session, or trading alongside an open cash market.
   */
  futures: Array<{ session: string; live: boolean; moves: InstrumentMove[] }>;
}

export function regionParts(region: RegionMoves): RegionParts {
  const current: InstrumentMove[] = [];
  const earlier = new Map<string, InstrumentMove[]>();
  const futures = new Map<string, InstrumentMove[]>();
  const add = (groups: Map<string, InstrumentMove[]>, move: InstrumentMove) => groups.set(move.session, [...(groups.get(move.session) ?? []), move]);
  for (const move of region.moves) {
    if (move.kind === 'future') add(futures, move);
    else if (region.session !== null && move.session < region.session) add(earlier, move);
    else current.push(move);
  }
  const newestFirst = (groups: Map<string, InstrumentMove[]>) => [...groups.entries()].sort(([a], [b]) => b.localeCompare(a));
  const day = region.session;
  return {
    current,
    earlier: newestFirst(earlier).map(([session, moves]) => ({ session, moves })),
    futures: newestFirst(futures).map(([session, moves]) => ({
      session,
      live: day !== null && (session > day || (session === day && region.trading)),
      moves,
    })),
  };
}

/** Where the facts tie a figure to its own day, when that is not the day of the block it sits in. */
function ownSessionFact(move: InstrumentMove, against: string | null): string {
  const own = ownDay(move, against);
  if (!own || !against) return '';
  return own < against ? `, last session read ${own} (not ${against})` : `, session ${own} (not ${against})`;
}

function moveFact(move: InstrumentMove, against: string | null): string {
  const parts = [dayFact(move), `5 sessions ${formatChange(move.change5d, move.unit)}`];
  if (move.change20d !== null) parts.push(`20 sessions ${formatChange(move.change20d, move.unit)}`);
  if (move.fromHigh !== null) parts.push(move.fromHigh >= 0 ? 'at its 3-month high' : `${Math.abs(move.fromHigh).toFixed(1)}% below its 3-month high`);
  return `${move.label} (${move.market}) ${formatLevel(move)}${ownSessionFact(move, against)}: ${parts.join(', ')}${move.trading ? ' - still trading' : ''}`;
}

/**
 * The facts block a model is grounded on: every figure it may quote, labelled, with its session.
 * Plain text, one line per instrument, grouped by region - a line from another session than its
 * region's names that session, and futures are grouped apart under their own.
 */
export function worldFactsText(snapshot: WorldSnapshot): string {
  const lines: string[] = [`WORLD MARKETS (daily closes from Yahoo; computed ${snapshot.asOf}):`];
  for (const region of snapshot.regions) {
    const { current, earlier, futures } = regionParts(region);
    const cash = [...current, ...earlier.flatMap((group) => group.moves)];
    if (cash.length) {
      lines.push(`${region.label} - session ${region.session ?? 'unknown'}${region.trading ? ', a market is trading now' : ', closed'}:`);
      for (const move of cash) lines.push(`- ${moveFact(move, region.session)}`);
    }
    for (const group of futures) {
      const cashDay = cash.length && region.session && region.session !== group.session ? `; the cash session above is ${region.session}` : '';
      const state = group.live ? 'trading now - a live price, not a close' : 'latest price';
      lines.push(`${region.label} futures - session ${group.session}, ${state}${cashDay}:`);
      for (const move of group.moves) lines.push(`- ${moveFact(move, group.session)}`);
    }
  }
  const pulse = snapshot.techPulse;
  lines.push(
    `TECH PULSE: ${PULSE_WORDS[pulse.level]} - average 5-session change ${formatChange(pulse.avg5d)} across ${pulse.count} technology names and gauges, ${pulse.down5d} of ${pulse.count} down.`,
  );
  for (const entry of pulse.byRegion) lines.push(`- ${entry.label} tech average over 5 sessions: ${formatChange(entry.avg5d)} (${entry.count} names)`);
  if (snapshot.notable.length) {
    lines.push('NOTABLE MOVES:');
    for (const move of snapshot.notable.slice(0, 10)) {
      const own = ownDay(move, regionDayOf(snapshot, move));
      lines.push(`- ${move.label}${own ? ` (session ${own})` : ''}: ${move.flags.map((flag) => flagWords(move, flag)).join('; ')}`);
    }
  }
  if (snapshot.themes?.length) {
    lines.push('THEMES (companies worldwide, each over its own last 5 sessions):');
    for (const theme of snapshot.themes) {
      // The supply-chain layers get one short line; the five headline themes also name both ends.
      const ends = theme.id.startsWith('ai-')
        ? ''
        : `; ${theme.worst.label} ${formatChange(theme.worst.change5d)} to ${theme.best.label} ${formatChange(theme.best.change5d)}${theme.funds.map((fund) => `; ${fund.label} ${formatChange(fund.change5d)}`).join('')}`;
      lines.push(`- ${theme.label}: average ${formatChange(theme.avg5d)}, ${theme.down5d} of ${theme.count} down${ends}`);
    }
  }
  if (snapshot.missing.length) lines.push(`NOT READ THIS TIME: ${snapshot.missing.join(', ')}`);
  return lines.join('\n');
}

/** Words in a question that ask for a theme's names. */
const THEME_WORDS: Record<string, RegExp> = {
  chips: /\b(chips?|chipmakers?|semiconductors?|semis)\b/i,
  robotics: /\b(robots?|robotics|humanoids?|automation)\b/i,
  quantum: /\bquantum\b/i,
  cybersecurity: /\b(cyber|cybersecurity)\b/i,
  ai: /\b(ai|artificial intelligence)\b/i,
  'ai-equipment': /\b(chip equipment|lithography)\b/i,
  'ai-foundry': /\bfoundr(y|ies)\b/i,
  'ai-memory': /\b(memory|hbm|dram)\b/i,
  'ai-packaging': /\bpackaging\b/i,
  'ai-servers-networking': /\b(servers?|networking|optical)\b/i,
  'ai-power-cooling': /\b(power|cooling|electricity|transformers?)\b/i,
  'ai-data-centres': /\bdata ?cent(re|er)s?\b/i,
  'ai-models-software': /\b(ai models?|ai software|frontier labs?|hyperscalers?)\b/i,
};
const MAX_THEME_LINES = 24;

/** The figures for the theme-only names a question asks about, by name or by theme - '' when it asks for none. */
export function themeFactsText(snapshot: WorldSnapshot, question: string): string {
  const named = new Set(instrumentsMentioned(question).map((instrument) => instrument.symbol));
  const asked = Object.keys(THEME_WORDS).filter((id) => THEME_WORDS[id]!.test(question));
  // The narrowest theme asked for wins: "AI memory" means memory, not all of AI.
  const themes = asked.some((id) => id !== 'ai') ? asked.filter((id) => id !== 'ai') : asked;
  const extra = snapshot.moves.filter((move) => move.themeOnly);
  const byName = extra.filter((move) => named.has(move.symbol));
  const byTheme = extra
    .filter((move) => !named.has(move.symbol) && themes.some((id) => move.themes?.includes(id)))
    .sort((a, b) => Math.abs(b.change5d ?? 0) - Math.abs(a.change5d ?? 0));
  const picked = [...byName, ...byTheme].slice(0, MAX_THEME_LINES);
  if (!picked.length) return '';
  return `THEME NAMES THEY ASKED ABOUT (daily closes; each line says its session):\n${picked.map((move) => `- ${moveFact(move, null)} (session ${move.session})`).join('\n')}`;
}

// --- Telegram ---------------------------------------------------------------------------------

/** "Nikkei 225 -1.4%" - and its own day when that is not the day its line is dated by: "Nikkei 225 +0.4% (Mon 23 Nov)". */
function chip(move: InstrumentMove, period: '1d' | '5d', against: string | null | undefined): string {
  const value = period === '1d' ? dayFigure(move) : formatChange(move.change5d, move.unit);
  const own = ownDay(move, against);
  return `${escapeHtml(move.label)} ${value}${own ? ` (${escapeHtml(sessionLabel(own))})` : ''}`;
}

/** A macro gauge: its level and day move - "VIX volatility 18.20 (+3.1%)", with its own day when it differs. */
function gauge(move: InstrumentMove, against: string | null): string {
  const own = ownDay(move, against);
  return `${escapeHtml(move.label)} ${escapeHtml(formatLevel(move))} (${dayFigure(move)}${own ? `, ${escapeHtml(sessionLabel(own))}` : ''})`;
}

const REGION_EMOJI: Record<WorldRegion, string> = { asia: '🌏', europe: '🌍', us: '🌎', australia: '🇦🇺', macro: '🧭' };

/**
 * One region as a few short lines: its indices, its futures (their own session, never under the cash
 * close), its technology names, its small caps, then anything from an earlier session under that
 * session's date.
 */
export function regionHtml(region: RegionMoves): string {
  const { current, earlier, futures } = regionParts(region);
  // A region read only through its futures has no close to name: the futures line carries its own date.
  const cash = current.length > 0 || earlier.length > 0;
  const status = region.region === 'macro' || !cash ? '' : region.trading ? ' - trading now' : ` - ${sessionLabel(region.session)} close`;
  const lines = [`${REGION_EMOJI[region.region]} <b>${escapeHtml(region.label)}</b>${escapeHtml(status)}`];
  const asOf = (group: { session: string; moves: InstrumentMove[] }, format: (move: InstrumentMove) => string) =>
    `As of ${escapeHtml(sessionLabel(group.session))}: ${group.moves.map(format).join(' · ')}`;
  if (region.region === 'macro') {
    // Its gauges trade on different calendars: once one carries its own day, the others' day is said too.
    if (current.some((move) => move.session !== region.session)) lines[0] += escapeHtml(` - ${sessionLabel(region.session)} unless dated`);
    if (current.length) lines.push(current.map((move) => gauge(move, region.session)).join(' · '));
    for (const group of earlier) lines.push(asOf(group, (move) => gauge(move, group.session)));
    return lines.join('\n');
  }
  const headline = current.filter((move) => move.kind === 'index' && !move.tech && !move.smallCap);
  const tech = current.filter((move) => move.tech);
  const small = current.filter((move) => move.smallCap);
  if (headline.length) lines.push(headline.map((move) => chip(move, '1d', region.session)).join(' · '));
  for (const group of futures) {
    lines.push(`${group.live ? 'Futures now' : 'Futures'}, ${escapeHtml(sessionLabel(group.session))}: ${group.moves.map((move) => chip(move, '1d', group.session)).join(' · ')}`);
  }
  if (tech.length) lines.push(`Tech: ${tech.map((move) => chip(move, '1d', region.session)).join(' · ')}`);
  if (small.length) lines.push(`Small caps: ${small.map((move) => `${chip(move, '1d', region.session)} (5 sessions ${formatChange(move.change5d)})`).join(' · ')}`);
  for (const group of earlier) lines.push(asOf(group, (move) => chip(move, '1d', group.session)));
  return lines.join('\n');
}

/** The tech pulse line: the description, then the biggest falls and rises behind it. */
export function techPulseHtml(pulse: TechPulse): string {
  if (pulse.level === 'unknown') return '';
  const icon = pulse.level === 'selloff' ? '⚠️' : pulse.level === 'weak' ? '🔻' : pulse.level === 'rally' || pulse.level === 'firm' ? '🔺' : '➖';
  const lines = [
    `${icon} <b>Tech pulse: ${escapeHtml(PULSE_WORDS[pulse.level])}</b> - ${pulse.down5d} of ${pulse.count} tech names and gauges are down over five sessions (average ${formatChange(pulse.avg5d)}).`,
  ];
  if (pulse.worst.length) lines.push(`Biggest falls: ${pulse.worst.map((move) => chip(move, '5d', move.regionSession)).join(' · ')}`);
  if (pulse.best.length && (pulse.level === 'firm' || pulse.level === 'rally' || pulse.level === 'steady')) {
    lines.push(`Biggest rises: ${pulse.best.map((move) => chip(move, '5d', move.regionSession)).join(' · ')}`);
  }
  return lines.join('\n');
}

/** Moves that earned a word, as short lines - at most `limit`. */
export function notableHtml(snapshot: WorldSnapshot, limit = 5): string {
  const listed = snapshot.notable.filter((move) => move.flags.some((flag) => flag !== 'three_month_high')).slice(0, limit);
  // Lines from different sessions (a coin's Saturday beside a Friday close) each say theirs.
  const mixed = new Set(listed.map((move) => move.session)).size > 1;
  const lines = listed.map((move) => {
    const own = mixed ? move.session : ownDay(move, regionDayOf(snapshot, move));
    const words = move.flags.filter((flag) => flag !== 'three_month_high').map((flag) => flagWords(move, flag)).join('; ');
    return `• ${escapeHtml(move.label)}${own ? ` (${escapeHtml(sessionLabel(own))})` : ''}: ${escapeHtml(words)} (${formatChange(move.change1d, move.unit)} ${dayChangeSince(move) ? escapeHtml(dayPeriod(move)) : 'day'}, ${formatChange(move.change5d, move.unit)} over 5 sessions)`;
  });
  return lines.length ? `<b>Worth knowing</b>\n${lines.join('\n')}` : '';
}

/** The regions in a read's order, for the evening (Asia first) or the morning (the US first). */
export function regionsFor(snapshot: WorldSnapshot, order: readonly WorldRegion[]): RegionMoves[] {
  return order.map((region) => snapshot.regions.find((entry) => entry.region === region)).filter((entry): entry is RegionMoves => Boolean(entry));
}

export { REGION_LABEL };

/** One of a region's other indexes, shown when its tile is opened. `session` is the market's own date. */
export interface WorldCardIndex {
  name: string;
  change: string;
  tone: 'up' | 'down' | 'flat';
  session: string;
}

/** One market region on Home's Markets card: its headline index on the region's own day. */
export interface WorldCardRow {
  region: WorldRegion;
  label: string;
  /** The headline index's name, or null when none was read for the region's day. */
  index: string | null;
  /** Its symbol ("^N225"), which a tile's 30-session line is asked for by; null with no index. Absent on an answer from before it was sent. */
  symbol?: string | null;
  /** "-3.8%", or null with no index. */
  change: string | null;
  tone: 'up' | 'down' | 'flat';
  /** Its exchange was in its session when the board was read. Whether it still is, the card decides from `freshUntil`. */
  trading: boolean;
  /** "Thu 17 Dec close", "Fri 18 Dec session" while trading, or "No index close read". */
  day: string;
  /** The market's own date the move is from (YYYY-MM-DD), or null with no index. */
  session: string | null;
  /** The earlier close the change is measured from, when it is not the day before ("Thu 17 Dec"). */
  since: string | null;
  /** The region's other indexes with a move read, in the contract's order. Absent on an answer from before it was sent. */
  rest?: WorldCardIndex[];
}

/** What Home's Markets card shows: nothing personal, only the stored board cut down. */
export interface WorldCard {
  /** When the board was read (ISO). */
  asOf: string;
  /** When the board stops being fresh (ISO): until then a trading market is "trading now". */
  freshUntil: string;
  rows: WorldCardRow[];
}

/** The card's short name for an index: "STOXX 600", as home-widgets-markets.html writes it. */
const cardIndexName = (label: string): string => (label === 'STOXX Europe 600' ? 'STOXX 600' : label);

const toneOf = (change: number): WorldCardRow['tone'] => (change > 0 ? 'up' : change < 0 ? 'down' : 'flat');

/**
 * The board cut to one headline index per market region (the macro gauges stay on Updates), chosen
 * as the Updates board chooses it: an index from the region's own day with a day's change.
 */
export function worldCard(snapshot: WorldSnapshot, freshUntil: string): WorldCard {
  const rows = snapshot.regions
    .filter((region) => region.region !== 'macro')
    .map((region): WorldCardRow => {
      const { current } = regionParts(region);
      const index = current.find((move) => move.kind === 'index' && move.session === region.session && move.change1d !== null) ?? null;
      if (!index) return { region: region.region, label: region.label, index: null, change: null, symbol: null, tone: 'flat', trading: false, day: 'No index close read', session: null, since: null };
      const since = dayChangeSince(index);
      const change = index.change1d as number;
      return {
        region: region.region,
        label: region.label,
        index: cardIndexName(index.label),
        symbol: index.symbol,
        change: formatChange(change, index.unit),
        tone: toneOf(change),
        trading: region.trading,
        day: `${sessionLabel(region.session)} ${region.trading ? 'session' : 'close'}`,
        session: region.session,
        since: since ? sessionLabel(since) : null,
        // Every other index of the region, each with its own day: one that has not traded since keeps its last.
        rest: region.moves
          .filter((move) => move.kind === 'index' && move.symbol !== index.symbol && move.change1d !== null)
          .map((move) => ({ name: cardIndexName(move.label), change: formatChange(move.change1d as number, move.unit), tone: toneOf(move.change1d as number), session: move.session })),
      };
    });
  return { asOf: snapshot.asOf, freshUntil, rows };
}

/** The market regions of Home's Markets card, in reading order (the macro gauges stay on Updates). */
const CARD_REGIONS: readonly WorldRegion[] = REGION_ORDER.filter((region) => region !== 'macro');

/** Every index the card can show, in the contract's order: what it asks the recorded closes for. */
export const WORLD_CARD_INDEX_SYMBOLS: readonly string[] = BOARD_INSTRUMENTS.filter(
  (instrument) => instrument.kind === 'index' && CARD_REGIONS.includes(instrument.region),
).map((instrument) => instrument.symbol);

/** The card drawn from recorded closes alone, when no board is stored. Every row is a completed close. */
export interface RecordedWorldCard {
  rows: WorldCardRow[];
}

/**
 * Home's Markets card from the recorded closes (table world_sessions) when no board is stored.
 * One index per region, chosen as the board chooses it: the first in the contract's order with the
 * region's newest recorded day, and its change from the close before. Each row carries its own day
 * and is never trading: these are finished sessions, not a read of the market as it is.
 */
export function recordedWorldCard(series: ReadonlyMap<string, StoredSeries>): RecordedWorldCard {
  const rows = CARD_REGIONS.map((region): WorldCardRow => {
    const label = REGION_LABEL[region];
    const recorded = BOARD_INSTRUMENTS.filter((instrument) => instrument.region === region && instrument.kind === 'index')
      .map((instrument) => ({ instrument, stored: series.get(instrument.symbol) }))
      .filter((entry): entry is { instrument: (typeof BOARD_INSTRUMENTS)[number]; stored: StoredSeries } => {
        const closes = entry.stored?.bars.closes ?? [];
        const last = closes[closes.length - 1];
        const prior = closes[closes.length - 2];
        return closes.length >= 2 && Number.isFinite(last) && Number.isFinite(prior) && (prior as number) > 0;
      });
    const day = recorded.reduce<string | null>((newest, entry) => (newest === null || entry.stored.latest > newest ? entry.stored.latest : newest), null);
    const pick = recorded.find((entry) => entry.stored.latest === day);
    if (!pick || !day) return { region, label, index: null, change: null, symbol: null, tone: 'flat', trading: false, day: 'No index close recorded', session: null, since: null };
    const moveOf = ({ stored }: (typeof recorded)[number]) => ((stored.bars.closes.at(-1) as number) / (stored.bars.closes.at(-2) as number) - 1) * 100;
    const change = moveOf(pick);
    return {
      region,
      label,
      index: cardIndexName(pick.instrument.label),
      symbol: pick.instrument.symbol,
      change: formatChange(change),
      tone: toneOf(change),
      trading: false,
      day: `${sessionLabel(day)} close`,
      session: day,
      since: null,
      rest: recorded
        .filter((entry) => entry !== pick)
        .map((entry) => ({ name: cardIndexName(entry.instrument.label), change: formatChange(moveOf(entry)), tone: toneOf(moveOf(entry)), session: entry.stored.latest })),
    };
  });
  return { rows };
}

/** How many days a region tile's small line covers (Home v3's Markets tiles). */
export const REGION_LINE_DAYS = 30;
/** How far back the closes are read, so a holiday at the start still leaves a close to measure from. */
export const REGION_LINE_WINDOW_DAYS = 50;

/** A region tile's small line: one index's recorded closes, oldest first, with the days they run between. */
export interface RegionLine {
  symbol: string;
  closes: number[];
  /** The first and last recorded day drawn, YYYY-MM-DD in the market's own time. */
  from: string;
  to: string;
}

/**
 * The last 30 days of one index's recorded closes, for the small line on its region tile. It starts at the last
 * close on or before the day 30 days back, so a line that starts on a weekend or a holiday still covers the 30.
 * Recorded closes only: never a figure worked out to fill a gap. Fewer than two closes is no line, and null says so.
 */
export function regionLine(series: ReadonlyMap<string, StoredSeries>, symbol: string, days: number = REGION_LINE_DAYS): RegionLine | null {
  const bars = series.get(symbol)?.bars;
  if (!bars) return null;
  const points = bars.closes
    .map((close, index) => ({ close, day: new Date((bars.times[index] ?? Number.NaN) * 1000) }))
    .filter((point) => Number.isFinite(point.close) && point.close > 0 && Number.isFinite(point.day.getTime()))
    .map((point) => ({ close: point.close, day: point.day.toISOString().slice(0, 10) }));
  const last = points[points.length - 1];
  if (!last || points.length < 2) return null;
  const back = new Date(Date.parse(`${last.day}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
  const start = points.reduce((kept, point, index) => (point.day <= back ? index : kept), 0);
  const drawn = points.slice(start);
  return drawn.length < 2 ? null : { symbol, closes: drawn.map((point) => point.close), from: drawn[0]!.day, to: last.day };
}

/** A day as Home writes it, "Fri 18 Dec": some date data puts a comma after the weekday, which Updates and Telegram keep. */
const homeDay = (words: string): string => words.replace(/^([A-Z][a-z]{2}), /, '$1 ');

const withinTheWeek = (session: string, nowMs: number) => (nowMs - Date.parse(`${session}T00:00:00Z`)) / 86_400_000 < 6;

/**
 * The day at a region tile's top right, only where it is not the day the card's second line gives: "Now" for a
 * market still trading, "Fri" for a close in the last week, "4 Dec" for an older one. "Now" holds only while the
 * board is fresh; after that the figure is that day's.
 */
export function tileDay(row: WorldCardRow, freshUntil: string, nowMs: number, shared: string | null): string | undefined {
  if (row.session === null) return undefined;
  if (row.trading && nowMs < Date.parse(freshUntil)) return 'Now';
  if (!row.trading && row.session === shared) return undefined;
  const at = new Date(`${row.session}T12:00:00Z`);
  if (Number.isNaN(at.getTime())) return undefined;
  return at.toLocaleDateString('en-AU', withinTheWeek(row.session, nowMs) ? { weekday: 'short', timeZone: 'UTC' } : { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/** The close most of the card's rows are from; the newest when two days tie. Null when no row is a finished close. */
export function sharedCloseDay(rows: readonly WorldCardRow[]): string | null {
  const counts = new Map<string, number>();
  for (const row of rows) if (row.index && !row.trading && row.session) counts.set(row.session, (counts.get(row.session) ?? 0) + 1);
  return [...counts].sort(([dayA, a], [dayB, b]) => b - a || dayB.localeCompare(dayA))[0]?.[0] ?? null;
}

/** "Fri 4 Dec close". */
export const datedClose = (session: string): string => `${homeDay(sessionLabel(session))} close`;

/** "Friday's close" for a close in the last week, "Fri 4 Dec close" for an older one, so an old Friday is never read as the last. */
export function closeDayWords(session: string, nowMs: number): string {
  const at = Date.parse(`${session}T00:00:00Z`);
  if (!Number.isFinite(at)) return datedClose(session);
  return withinTheWeek(session, nowMs) ? `${new Date(at).toLocaleDateString('en-AU', { weekday: 'long', timeZone: 'UTC' })}'s close` : datedClose(session);
}
