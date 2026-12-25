import { LocalTime } from '@/components/LocalTime';
import { behindItsRegion, dayChangeSince, type InstrumentMove, type RegionMoves, type WorldSnapshot } from '@/lib/world/compute';
import { getWorldSnapshot } from '@/lib/world/fetch';
import { getMarketContextLive } from '@/lib/market-context-live';
import type { MarketContextSnapshot } from '@/lib/market-context';
import { dayPeriod, formatChange, formatLevel, PULSE_WORDS, regionParts, regionStatus, sessionLabel } from '@/lib/world/text';
import { panelClass } from '@/lib/ui';
import { UpdateRow } from './UpdateRow';
import { ChevronRight } from 'lucide-react';
import { WorldThemes } from './WorldThemes';
import { MoodOnBoard } from '@/components/market-mood/MoodOnBoard';
import { readMarketMood, type MoodRead } from '@/lib/market-mood/read';

/**
 * The world board on the Updates page - how every market Lyra reads stands right now: Asia, Europe,
 * the US and Australia, their technology leaders, and the macro gauges. Every figure is two daily
 * closes and a subtraction (src/lib/world/compute.ts); nothing is a forecast. Rises and falls use
 * the app's usual colours, except volatility and yields, whose direction is not good or bad.
 *
 * Each card is headed by its region's day. A market from another day says so: a later one carries
 * its date beside its name, an earlier one (shut for a holiday) sits under "As of" that day, and the
 * index futures sit under their own session - live overnight, never under the cash market's close.
 */

const NEUTRAL_KINDS = new Set(['volatility', 'rate']);

/** The macro card's name and lead figure as revision 3 draws them. The rows inside still name each gauge. */
const MACRO_TITLE = 'Rates, currencies, commodities';
const MACRO_LEAD = 'AUDUSD=X';

/** Crypto Fear and Greed from the hourly market snapshot: a 0 to 100 read of crypto mood, not a price. */
export interface CryptoMood {
  index: number;
  label: string | null;
  /** When the hourly snapshot read it. The gauges' card is headed "unless dated", so the row is dated. */
  capturedAt: string;
}

export const MOOD_SOURCE_URL = 'https://alternative.me/crypto/fear-and-greed-index/';
/** A snapshot older than this is not shown: the hourly job has missed more than two runs. */
export const MOOD_FRESH_MS = 3 * 60 * 60 * 1000;
/** The board never waits on the mood read for longer than this. */
export const MOOD_WAIT_MS = 2_000;

/** The row's figure from the latest snapshot, or null for a sample, an unread figure or a snapshot over 3 hours old. */
export function moodFrom(market: MarketContextSnapshot, now: number): CryptoMood | null {
  if (market.source !== 'live' || market.fearGreedIndex === null) return null;
  const at = Date.parse(market.capturedAt);
  if (!Number.isFinite(at) || now - at > MOOD_FRESH_MS) return null;
  return { index: market.fearGreedIndex, label: market.fearGreedLabel, capturedAt: market.capturedAt };
}

/** It left Home's Markets tape for the render and sits with the gauges here, so nothing a reader had is gone (Lyra-comms, 21 Dec). */
function MoodRow({ mood }: { mood: CryptoMood }) {
  return (
    <li className="flex min-h-[52px] items-center gap-3 py-2">
      <span className="min-w-0 flex-1">
        <span className="block break-words text-body font-semibold text-ink">Crypto Fear &amp; Greed</span>
        <span className="block text-xs text-ink-3">
          0 to 100 ·{' '}
          <a href={MOOD_SOURCE_URL} target="_blank" rel="noreferrer" className="text-blue-info underline-offset-2 hover:underline">
            alternative.me
          </a>
          , read <LocalTime iso={mood.capturedAt} />
        </span>
      </span>
      <span className="text-body font-semibold tabular-nums text-ink-2">
        {mood.index}
        {mood.label ? ` ${mood.label}` : ''}
      </span>
    </li>
  );
}

/**
 * "23 of 30 tech names down · Thu 24 Dec close": each technology name's day move on its own region's day, as the region
 * cards count. Regions can stand on different days and some may still be trading, and the count says so.
 */
export function techBreadth(moves: InstrumentMove[]): string | undefined {
  const onTheDay = moves.filter((move) => move.tech && !move.themeOnly && move.change1d !== null && !behindItsRegion(move));
  const up = onTheDay.filter((move) => move.change1d! > 0).length;
  const down = onTheDay.filter((move) => move.change1d! < 0).length;
  if (!onTheDay.length || up === down) return undefined;
  return `${Math.max(up, down)} of ${onTheDay.length} tech names ${up > down ? 'up' : 'down'} · ${countedOn(onTheDay)}`;
}

/** The day, or days, a count's moves are from, in the region cards' words. */
function countedOn(moves: InstrumentMove[]): string {
  const days = [...new Set(moves.map((move) => move.session))].sort();
  const first = sessionLabel(days[0]!);
  const trading = moves.filter((move) => move.trading).length;
  const still = trading === moves.length ? ', still trading' : ', some still trading';
  if (days.length === 1) return trading ? `${first}${still}` : `${first} close`;
  return `each market's ${trading ? 'latest day' : 'last close'} (${first} to ${sessionLabel(days[days.length - 1]!)})${trading ? still : ''}`;
}

function tone(move: InstrumentMove, value: number | null): string {
  if (value === null || NEUTRAL_KINDS.has(move.kind)) return 'text-ink-2';
  return value >= 0 ? 'text-positive' : 'text-negative';
}

/** The move's own day when it is not `against`, the day the rows around it are dated by. */
function ownDay(move: InstrumentMove, against: string | null | undefined): string | null {
  return against && move.session !== against ? move.session : null;
}

function Row({ move, against }: { move: InstrumentMove; against: string | null }) {
  const own = ownDay(move, against);
  const since = dayChangeSince(move);
  return (
    <li className="flex min-h-[52px] items-center gap-3 py-2">
      <span className="min-w-0 flex-1">
        <span className="block break-words text-body font-semibold text-ink" title={`${move.label} (${move.market})`}>{move.label}</span>
        <span className="block text-xs text-ink-3">
          {formatLevel(move)} · five days {formatChange(move.change5d, move.unit)} · {move.market}
          {move.trading ? ' · live' : ''}
          {move.movingAt ? <> · at <LocalTime iso={move.movingAt} /></> : null}
          {own ? ` · ${sessionLabel(own)}` : ''}
          {since ? ` · change since ${sessionLabel(since)}` : ''}
        </span>
      </span>
      <span className={`text-body font-semibold tabular-nums ${tone(move, move.change1d)}`}>
        <span className="sr-only">{dayPeriod(move)} </span>
        {formatChange(move.change1d, move.unit)}
      </span>
    </li>
  );
}

/** Rows that belong to one other session than the card's, under a line naming it. */
function Group({ title, moves }: { title: string; moves: InstrumentMove[] }) {
  return (
    <div className="mt-1.5 border-t border-line pt-1">
      <p className="text-xs uppercase tracking-wide text-ink-3">{title}</p>
      <ul className="divide-y divide-line/50">
        {moves.map((move) => (
          <Row key={move.symbol} move={move} against={null} />
        ))}
      </ul>
    </div>
  );
}

function RegionCard({ region, mood }: { region: RegionMoves; mood?: CryptoMood | null }) {
  const { current, earlier, futures } = regionParts(region);
  // A region read only through its futures has no close to name: the futures carry their own date.
  const cash = current.length > 0 || earlier.length > 0;
  // Do not mix yesterday's holiday closes, later sessions or overnight futures into the breadth count.
  const sameDay = current.filter((move) => move.session === region.session && move.change1d !== null);
  const index = sameDay.find((move) => move.kind === 'index');
  // The macro gauges trade on different calendars, so the card names the day its undated rows are from.
  const status = region.region === 'macro' ? `${sessionLabel(region.session)} unless dated` : !cash ? '' : regionStatus(region, index ? [index] : sameDay);
  const up = sameDay.filter((move) => move.change1d! > 0).length;
  const down = sameDay.filter((move) => move.change1d! < 0).length;
  const breadth = index && sameDay.length > 1 && up !== down ? `${Math.max(up, down)} of ${sameDay.length} ${up > down ? 'up' : 'down'}` : '';
  // The gauges have no index: the Australian dollar leads their card, by name and level.
  const lead = region.region === 'macro' ? current.find((move) => move.symbol === MACRO_LEAD) : undefined;
  const line = lead ? `${lead.label} ${formatLevel(lead)}` : breadth;
  const figure = index ?? lead;
  return (
    <details className="group/region">
      <summary className="flex min-h-[52px] cursor-pointer list-none items-center gap-3 py-1 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <span className="block text-body font-semibold text-ink">{region.region === 'macro' ? MACRO_TITLE : region.label}</span>
          <span className="block text-xs text-ink-3">
            {line}
            {lead?.movingAt ? <> at <LocalTime iso={lead.movingAt} /></> : null}
            {line && status ? ' · ' : ''}
            {status}
          </span>
        </span>
        {figure && (
          <span className="max-w-[45%] text-right">
            <span className={`block text-body font-semibold tabular-nums ${tone(figure, figure.change1d)}`}>{formatChange(figure.change1d, figure.unit)}</span>
            {index && <span className="block text-xs text-ink-3">{index.label}</span>}
          </span>
        )}
        <ChevronRight aria-hidden size={16} strokeWidth={1.75} className="shrink-0 text-ink-3 group-open/region:rotate-90" />
      </summary>
      {current.length || mood ? (
        <ul className="divide-y divide-line">
          {current.map((move) => (
            <Row key={move.symbol} move={move} against={region.session} />
          ))}
          {mood ? <MoodRow mood={mood} /> : null}
        </ul>
      ) : null}
      {futures.map((group) => (
        <Group key={`futures-${group.session}`} title={`${group.live ? 'Futures now' : 'Futures'}, ${sessionLabel(group.session)}`} moves={group.moves} />
      ))}
      {earlier.map((group) => (
        <Group key={`earlier-${group.session}`} title={`As of ${sessionLabel(group.session)}`} moves={group.moves} />
      ))}
    </details>
  );
}

/** "Tokyo Electron -8.0%", with its own day when that is not its region's: "Tokyo Electron -8.0% (Fri 20 Nov)". */
function pulseChip(move: InstrumentMove): string {
  const own = ownDay(move, move.regionSession);
  return `${move.label} ${formatChange(move.change5d)}${own ? ` (${sessionLabel(own)})` : ''}`;
}

export function WorldBoardView({ snapshot, mood = null, shares = null, open }: { snapshot: WorldSnapshot | null; mood?: CryptoMood | null; /** Lyra's Market mood for US shares. */ shares?: MoodRead | null; /** Starts open, one line a region, as the Full read page draws it. */ open?: boolean }) {
  if (!snapshot || snapshot.moves.length === 0) return null;
  const pulse = snapshot.techPulse;
  // The names techPulse counts, a market shut since an earlier day among them: its five sessions end on that day.
  const pulsed = snapshot.moves.filter((move) => move.tech && !move.themeOnly && move.change5d !== null);
  const notable = snapshot.notable.filter((move) => move.flags.some((flag) => flag !== 'three_month_high')).slice(0, 5);
  // The closed row counts the last close, as the region cards do. The five-session pulse is under Themes and sources.
  const summary = techBreadth(snapshot.moves);
  return (
    <UpdateRow name="World markets" second={summary} open={open}>
      <section className="space-y-3" aria-labelledby="world-board-title">
        <div className="divide-y divide-line">
          {snapshot.regions.map((region) => (
            <RegionCard key={region.region} region={region} mood={region.region === 'macro' ? mood : null} />
          ))}
        </div>
        <MoodOnBoard read={shares} />

        <details className="space-y-3">
          <summary className="flex min-h-11 cursor-pointer items-center text-sub text-blue-info">Themes and sources</summary>
          <div className="space-y-1">
            <h2 id="world-board-title" className="text-sm font-semibold text-ink">
              The world right now
            </h2>
            <p className="text-xs text-ink-muted">
              Asia, Europe, the US and Australia, with each region&apos;s technology leaders. Daily closes from Yahoo. Board read at <LocalTime iso={snapshot.asOf} />
              {snapshot.recorded ? `, ${snapshot.recorded} of them saved after their market closed` : ''}. Each region names its day. The figure on the right is the change for that session.
            </p>
          </div>

          {pulse.level !== 'unknown' ? (
            <div className="space-y-1 rounded-control bg-well p-3">
              <p className="text-xs text-ink">
                <span className="font-semibold">Tech pulse: {PULSE_WORDS[pulse.level]}.</span> {pulse.down5d} of {pulse.count} technology names and gauges are down over
                the five sessions to {pulsed.length ? countedOn(pulsed) : 'the latest close'}. Average {formatChange(pulse.avg5d)}.
              </p>
              {pulse.worst.length ? <p className="text-xs text-ink-muted">Biggest falls: {pulse.worst.map(pulseChip).join(' · ')}</p> : null}
            </div>
          ) : null}

          {notable.length ? (
            <div className={`${panelClass} space-y-1 p-3`}>
              <h3 className="text-xs font-semibold text-ink">Worth knowing</h3>
              <ul className="space-y-1">
                {notable.map((move) => (
                  <li key={move.symbol} className="text-xs leading-relaxed text-ink-muted">
                    <span className="text-ink">{move.label}</span>
                    {` (${sessionLabel(move.session)})`}: {formatChange(move.change1d, move.unit)} {dayPeriod(move)}, {formatChange(move.change5d, move.unit)} over five sessions
                    {move.fromHigh !== null && move.fromHigh < 0 ? `, ${Math.abs(move.fromHigh).toFixed(1)}% below its three-month high` : ''}.
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <WorldThemes snapshot={snapshot} />

          {snapshot.missing.length ? <p className="text-xs text-ink-3">Not read this time: {snapshot.missing.join(', ')}.</p> : null}
        </details>
      </section>
    </UpdateRow>
  );
}

/** The mood figure from a live, recent snapshot only (moodFrom). */
async function liveMood(): Promise<CryptoMood | null> {
  return moodFrom(await getMarketContextLive(), Date.now());
}

/** A mood read, or null once `ms` has passed: a slow one never holds the board up. */
function withinDeadline<T>(read: Promise<T | null>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  return Promise.race([read.catch(() => null), late]).finally(() => clearTimeout(timer));
}

/**
 * The board as the Updates page streams it in, behind its own Suspense boundary: the market read
 * above it renders at once and never waits for forty quotes. The board's own read is bounded
 * (BOARD_DEADLINE_MS in src/lib/world/fetch.ts), and a board that cannot be read is no board.
 */
export async function WorldBoardLoader({
  load = () => getWorldSnapshot(),
  loadMood = liveMood,
  loadShares = () => readMarketMood(),
  moodWaitMs = MOOD_WAIT_MS,
  open,
}: {
  load?: () => Promise<WorldSnapshot>;
  loadMood?: () => Promise<CryptoMood | null>;
  loadShares?: () => Promise<MoodRead>;
  moodWaitMs?: number;
  open?: boolean;
}) {
  const [snapshot, mood, shares] = await Promise.all([load().catch(() => null), withinDeadline(loadMood(), moodWaitMs), withinDeadline(loadShares(), moodWaitMs)]);
  return <WorldBoardView snapshot={snapshot} mood={mood} shares={shares} open={open} />;
}
