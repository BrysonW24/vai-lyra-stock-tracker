'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Globe } from 'lucide-react';
import { Notice, TextAction } from '@/components/ScreenKit';
import { MarketTiles, type MarketTile } from '@/components/ScreenKitCharts';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { dayLabel, withinTheWeek } from '@/lib/local-day';
import { shortIndexName } from '@/lib/world/short-names';
import { closeDayWords, REGION_LABEL, REGION_LINE_SESSIONS, sharedCloseDay, type RecordedWorldCard, type RegionLine, type WorldCard, type WorldCardRow } from '@/lib/world/text';

/**
 * The states the card tells apart: still asking, nothing stored or recorded, could not read, the board
 * as read, and (when no board is stored) each region's recorded close.
 */
export type MarketsRead =
  | { status: 'loading' }
  | { status: 'empty' }
  | { status: 'failed' }
  | { status: 'stored'; card: WorldCard }
  | { status: 'recorded'; card: RecordedWorldCard };

/** Each index's recorded closes, by its symbol. Null or absent: no line is kept for it. */
export type RegionLines = Record<string, RegionLine | null>;

/** The four tiles in the order home-v3.html draws them: Australia first, then the day as it goes round. */
const REGIONS = ['australia', 'asia', 'europe', 'us'] as const;
const READ_TIMEOUT_MS = 8_000;
/** The figures wait this long for their small lines, then stand without them. */
export const LINES_WAIT_MS = 3_000;
/** Lines kept for less than the full 30 closes may start this many days apart and still share one sentence. */
const START_SLACK_DAYS = 5;
const DAY_MS = 86_400_000;
const SOURCE = 'Source: Yahoo Finance';
const TO = '/updates';

/**
 * The tiles nobody sees, which hold the card's height: the index each region usually shows, the widest move a day
 * brings, and a line; and a second set with the widest names a tile may carry (`shortIndex` keeps every name to
 * these). The card is drawn over them while it loads and with its figures, so it is as tall in both and nothing under
 * it on Home moves when they arrive. With no figure to draw, it is as short as what it says.
 */
export const HEIGHT_TILES: MarketTile[] = (
  [['Australia', 'ASX 200'], ['Asia', 'Nikkei 225'], ['Europe', 'STOXX 600'], ['United States', 'S&P 500']] as const
).map(([name, sub]) => ({ name, sub, move: '-10.0%', tone: 'flat', values: [1, 2] }));
const HEIGHT_TILES_WIDE = HEIGHT_TILES.map((tile, at) => ({ ...tile, sub: ['Nasdaq 100', 'IPC Mexico', 'Nikkei 225', 'STOXX 600'][at] }));

/** The tiles while the closes are being read: each region in its place, opening Updates, with no figure yet. */
const WAITING_TILES: MarketTile[] = REGIONS.map((region) => ({
  name: REGION_LABEL[region], sub: 'Reading', move: '', tone: 'flat', said: `${REGION_LABEL[region]}, reading, open Updates`, href: TO,
}));

/** The one index the shared list leaves whole (it fits the Telegram table) that is still too long for a tile. */
const TILE_ONLY: Record<string, string> = { '^RUT': 'Russell', 'Russell 2000': 'Russell' };
/**
 * An index's name as a tile writes it: never longer than "Nikkei 225", so it never takes a second line the hidden
 * tiles lack. The names are the shared ones (`short-names.ts`), so a tile and the Telegram pulse call an index the same.
 */
export const shortIndex = (name: string, symbol?: string | null): string => TILE_ONLY[symbol ?? name] ?? shortIndexName(symbol, name);

function isCard(value: unknown): value is WorldCard {
  if (!value || typeof value !== 'object') return false;
  const card = value as Partial<WorldCard>;
  return typeof card.asOf === 'string' && typeof card.freshUntil === 'string' && Array.isArray(card.rows);
}

function isRecordedCard(value: unknown): value is RecordedWorldCard {
  return Boolean(value) && typeof value === 'object' && Array.isArray((value as Partial<RecordedWorldCard>).rows);
}

/** The board the store already holds, asked for once by the card that shows it. `retry` asks once more. */
function useMarketsRead(): { read: MarketsRead; retry: () => void } {
  const [read, setRead] = useState<MarketsRead>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      controller.abort();
      setRead({ status: 'failed' });
    }, READ_TIMEOUT_MS);
    async function load() {
      try {
        const response = await fetch('/api/updates/world', { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error('World board unavailable');
        const result: unknown = await response.json();
        const body = (result ?? {}) as { ok?: unknown; status?: unknown; card?: unknown };
        if (controller.signal.aborted) return;
        if (body.ok === true && body.status === 'empty') setRead({ status: 'empty' });
        else if (body.ok === true && body.status === 'stored' && isCard(body.card)) setRead({ status: 'stored', card: body.card });
        else if (body.ok === true && body.status === 'recorded' && isRecordedCard(body.card)) setRead({ status: 'recorded', card: body.card });
        else throw new Error('Unexpected world board answer');
      } catch {
        if (!controller.signal.aborted) setRead({ status: 'failed' });
      } finally {
        window.clearTimeout(timer);
      }
    }
    void load();
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [attempt]);

  return {
    read,
    retry: () => {
      setRead({ status: 'loading' });
      setAttempt((n) => n + 1);
    },
  };
}

/** The recorded closes behind each tile's small line. Empty when none could be read: the figures then stand alone. */
function useRegionLines(rows: WorldCardRow[] | null): { ready: boolean; lines: RegionLines } {
  const symbols = [...new Set((rows ?? []).flatMap((row) => (row.symbol ? [row.symbol] : [])))].sort().join(',');
  const [answer, setAnswer] = useState<{ symbols: string; lines: RegionLines } | null>(null);
  useEffect(() => {
    if (!symbols) return undefined;
    let live = true;
    const settle = (lines: RegionLines) => {
      if (live) setAnswer((kept) => (kept?.symbols === symbols ? kept : { symbols, lines }));
    };
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      controller.abort();
      settle({});
    }, LINES_WAIT_MS);
    fetch(`/api/updates/world/lines?symbols=${encodeURIComponent(symbols)}`, { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => (response.ok ? ((await response.json()) as { ok?: boolean; lines?: RegionLines }) : null))
      .then((body) => settle(body?.ok && body.lines ? body.lines : {}))
      .catch(() => settle({}))
      .finally(() => window.clearTimeout(timer));
    return () => {
      live = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [symbols]);
  if (!symbols) return { ready: rows !== null, lines: {} };
  return answer?.symbols === symbols ? { ready: true, lines: answer.lines } : { ready: false, lines: {} };
}

/**
 * Home's Markets card. It mounts, and asks, only while the reader has the card on: a card that is off costs nothing.
 * The figures wait a moment for their lines, so the card is drawn once.
 */
export function HomeMarkets({ mood }: { /** Market mood's own row, under the tiles. */ mood?: ReactNode } = {}) {
  const { read, retry } = useMarketsRead();
  const rows = read.status === 'stored' || read.status === 'recorded' ? read.card.rows : null;
  const { ready, lines } = useRegionLines(rows);
  return <SimpleMarkets read={rows && !ready ? { status: 'loading' } : read} lines={lines} onRetry={retry} mood={mood} />;
}

const at = (day: string) => Date.parse(`${day}T00:00:00Z`);

/**
 * The lines that can share the card's one sentence about their span, and that sentence. Every line drawn covers the
 * same span: where an index has fewer closes kept than the rest, its line is left out, as the same width would stand
 * for fewer days.
 */
export function sameSpan(rows: readonly WorldCardRow[], lines: RegionLines): { drawn: Map<string, number[]>; words: string | null } {
  const all = rows.flatMap((row) => (row.symbol && lines[row.symbol] ? [lines[row.symbol]!] : [])).filter((line) => line.closes.length >= 2);
  if (all.length === 0) return { drawn: new Map(), words: null };
  const full = all.filter((line) => line.closes.length >= REGION_LINE_SESSIONS);
  const first = all.reduce((earliest, line) => (line.from < earliest ? line.from : earliest), all[0]!.from);
  const kept = full.length > 0 ? full : all.filter((line) => (at(line.from) - at(first)) / DAY_MS <= START_SLACK_DAYS);
  const words = full.length > 0 ? `Lines show ${REGION_LINE_SESSIONS} closes` : `Lines start ${dayLabel(first).replace(/^\S+ /, '')}`;
  return { drawn: new Map(kept.map((line) => [line.symbol, line.closes])), words };
}

/**
 * What sets a region's figure apart from a close on the day the card's second line gives, for the card's last line:
 * "since Mon" for a move measured from an earlier close than the day before, "Fri" for a close on another day this
 * week, "4 Dec" for an older one. It is said under the tiles and never on one: a tile is too narrow on a phone to hold
 * its region's name beside more words.
 */
export function ownDay(row: WorldCardRow, nowMs: number, shared: string | null): string | undefined {
  if (row.since) return `since ${row.since.replace(/,/g, '').split(' ')[0]}`;
  if (!row.session || row.session === shared) return undefined;
  const words = dayLabel(row.session);
  return withinTheWeek(row.session, new Date(nowMs)) ? words.split(' ')[0] : words.replace(/^\S+ /, '');
}

/**
 * The most letters the card's last line may hold. Room is kept for three lines on a phone and two from 440px wide, and
 * at 320 a line holds about 35 letters in a wide font. `lastLine` keeps to this in every case four regions can give.
 */
export const LAST_LINE_LETTERS = 85;

const SINCE = 'since ';

/** The line at one length of wording: 0 whole, 1 with "US" for United States, 2 with the source's name alone as well. */
function lineAt(step: 0 | 1 | 2, open: { head: string; regions: readonly string[] } | null, own: ReadonlyArray<readonly [region: string, day: string]>, lines: string | null): string {
  const name = (region: string) => (step > 0 && region === REGION_LABEL.us ? 'US' : region);
  const parts: string[] = open ? [`${open.head}: ${open.regions.map(name).join(', ')}`] : [];
  // Closes from another day: regions on the same day are named together ("Wed: Asia, Europe"), one alone is "Asia Wed".
  const byDay = new Map<string, string[]>();
  for (const [region, day] of own) if (!day.startsWith(SINCE)) byDay.set(day, [...(byDay.get(day) ?? []), name(region)]);
  for (const [day, regions] of byDay) parts.push(regions.length > 1 ? `${day}: ${regions.join(', ')}` : `${regions[0]} ${day}`);
  // Moves measured from an earlier close: "Europe since Mon" alone, "Since Mon: Asia, Europe" from one day, "Since: Asia Mon, Europe Thu" from several.
  const since = own.filter(([, day]) => day.startsWith(SINCE)).map(([region, day]) => [name(region), day.slice(SINCE.length)] as const);
  if (since.length === 1) parts.push(`${since[0]![0]} since ${since[0]![1]}`);
  else if (since.length > 1 && new Set(since.map(([, day]) => day)).size === 1) parts.push(`Since ${since[0]![1]}: ${since.map(([region]) => region).join(', ')}`);
  else if (since.length > 1) parts.push(`Since: ${since.map(([region, day]) => `${region} ${day}`).join(', ')}`);
  return [...parts, lines, step > 1 ? 'Yahoo Finance' : SOURCE].filter(Boolean).join(' · ');
}

/**
 * The card's last line: which markets were open when read, which regions' figures are from another day, what the small
 * lines cover, and the source. The markets, the days and the source are always said. When the whole of it is too long
 * for the room kept, the words about the lines go first; then "United States" is written "US"; then the source is
 * named without "Source:". Two regions back from different holidays while a third closed on another day needs all three.
 */
export function lastLine(open: { head: string; regions: readonly string[] } | null, own: ReadonlyArray<readonly [region: string, day: string]>, lines: string | null): string {
  const tries = [lineAt(0, open, own, lines), lineAt(0, open, own, null), lineAt(1, open, own, null), lineAt(2, open, own, null)];
  return tries.find((line) => line.length <= LAST_LINE_LETTERS) ?? tries.at(-1)!;
}

/** The four tiles, always four: a region with no close read says so in place of its index, with no figure. */
export function marketTiles(rows: readonly WorldCardRow[], lines: RegionLines, freshUntil: string, nowMs: number): { tiles: MarketTile[]; shared: string | null; foot: string } {
  const known = rows.filter((row) => row.index !== null && row.change !== null);
  const shared = sharedCloseDay(known);
  const { drawn, words } = sameSpan(known, lines);
  // Markets still trading are named together, and as trading now only while the board is fresh.
  const open = REGIONS.flatMap((region) => known.filter((row) => row.region === region && row.trading).map((row) => row.label));
  const trading = open.length ? { head: nowMs < Date.parse(freshUntil) ? 'Open now' : 'Was open', regions: open } : null;
  const days: Array<[string, string]> = [];
  const tiles = REGIONS.map((region): MarketTile => {
    const row = known.find((entry) => entry.region === region);
    if (!row) return { name: REGION_LABEL[region], sub: 'No close read', move: '', tone: 'flat', said: `${REGION_LABEL[region]}, no close read, open Updates`, href: TO };
    const own = row.trading ? undefined : ownDay(row, nowMs, shared);
    if (own) days.push([row.label, own]);
    return {
      name: row.label,
      sub: shortIndex(row.index!, row.symbol),
      move: row.change!,
      // Where the tile goes is said, and it is Updates: the region's own part comes later.
      said: `${row.label}, ${row.index} ${row.change}, open Updates`,
      tone: row.tone,
      values: row.symbol ? drawn.get(row.symbol) : undefined,
      href: TO,
    };
  });
  return { tiles, shared, foot: lastLine(trading, days, words) };
}

/**
 * "Markets" on Home, as home-v3.html draws it (the founder approved it on 24 Dec 2026): one tile a region, each with
 * the one index that stands for it, its latest move, and its last 30 closes as a small line. A tile opens Updates,
 * which has the rest of every region, and says so to a screen reader.
 *
 * The second line says the day the moves are from, once. The last line names any region whose figure is from another
 * day or from a market still trading, then says what the small lines cover and where the closes come from.
 *
 * The card is one height while it reads and with its figures, at every width: see `HEIGHT_TILES`. When nothing was
 * read, or the read failed, there are no tiles to come, so it keeps no room for them.
 */
export function SimpleMarkets({ read, lines = {}, onRetry, nowMs, mood }: { read: MarketsRead; lines?: RegionLines; onRetry?: () => void; nowMs?: number; /** Market mood's own row, one height in every state (`MoodRow`). */ mood?: ReactNode }) {
  const now = nowMs ?? Date.now();
  const stored = read.status === 'stored' || read.status === 'recorded';
  /** Tiles are here or on their way, so their room is kept. */
  const tiled = stored || read.status === 'loading';
  // Recorded closes are finished sessions, so none of them can be trading.
  const rows = !stored ? [] : read.status === 'stored' ? read.card.rows : read.card.rows.map((row) => ({ ...row, trading: false }));
  const freshUntil = read.status === 'stored' ? read.card.freshUntil : '';
  const { tiles, shared, foot } = marketTiles(rows, lines, freshUntil, now);
  const trading = rows.filter((row) => row.trading && row.session).map((row) => row.session!).sort().at(-1);
  const sub = read.status === 'loading' ? 'Reading the closes'
    : read.status === 'failed' ? 'Not read just now'
      : read.status === 'empty' ? 'No closes read yet'
        : shared ? closeDayWords(shared, now)
          // No finished close among them: every figure is from a market that was trading when the board was read.
          : !trading ? undefined
            : now < Date.parse(freshUntil) ? 'Trading now' : `${dayLabel(trading)}, while trading`;
  return (
    <SimpleSection title="Markets" icon={Globe} group="discover" sub={sub} href={TO} linkLabel="Open Updates">
      {/* Every list of tiles in here has two rows of one height, and the one that is seen fills the height the hidden
          ones keep. So a tile sits in the same place whatever it holds: with no figure yet, with one, on one line or two. */}
      {/* On the narrowest phones a tile gives its words 10px more (less padding, a smaller gap): "United States" needs
          about 106px in a wide font and a tile at 320 had 105. The hidden tiles are in here too, so they follow. */}
      <div data-markets-body className="grid py-[4px] [&>*]:col-start-1 [&>*]:row-start-1 [&_ul]:auto-rows-fr max-[365px]:[&_li>*]:px-[4px] max-[365px]:[&_ul]:gap-[4px]">
        {tiled ? (
          <>
            <div aria-hidden className="invisible"><MarketTiles tiles={HEIGHT_TILES} label="" /></div>
            <div aria-hidden className="invisible"><MarketTiles tiles={HEIGHT_TILES_WIDE} label="" /></div>
          </>
        ) : null}
        {read.status === 'loading' ? (
          // The four tiles are there to press from the first paint, where they will stay: Home counts a link that
          // arrives after it is drawn as a move, the same as one that shifts.
          <div aria-busy="true" className="grid">
            <MarketTiles tiles={WAITING_TILES} label="Markets by region" />
            <span className="sr-only">Reading the markets</span>
          </div>
        ) : read.status === 'failed' ? (
          <div className="grid content-start justify-items-start gap-[4px]">
            <Notice kind="trouble" headline="The markets could not be read just now." />
            {onRetry ? <TextAction label="Try again" onClick={onRetry} /> : null}
          </div>
        ) : read.status === 'empty' ? (
          <div className="grid content-start">
            <Notice headline="Lyra has read no market closes yet." />
          </div>
        ) : (
          <MarketTiles tiles={tiles} label="Markets by region" />
        )}
      </div>
      {/* The kept height counts the 4px above and below the words as well as their lines. */}
      <p data-markets-foot className={`pb-[4px] pt-[4px] text-small text-ink-3 ${tiled ? 'min-h-[calc(3lh+8px)] min-[440px]:min-h-[calc(2lh+8px)]' : ''}`}>{stored ? foot : SOURCE}</p>
      {mood}
    </SimpleSection>
  );
}
