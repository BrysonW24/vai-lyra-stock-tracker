'use client';

import { useEffect, useState } from 'react';
import { Globe } from 'lucide-react';
import { SKELETON } from '@/components/phone/Figure';
import { Notice, TextAction } from '@/components/ScreenKit';
import { MarketTiles, type MarketTile } from '@/components/ScreenKitCharts';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { dayLabel, withinTheWeek } from '@/lib/local-day';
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
 * brings, a line, and (in the second set) a day at the top right. Every state is drawn over them in the same space,
 * so the card is as tall while it loads, when it fails and with its figures, and nothing under it on Home moves.
 */
export const HEIGHT_TILES: MarketTile[] = (
  [['Australia', 'ASX 200'], ['Asia', 'Nikkei 225'], ['Europe', 'STOXX 600'], ['United States', 'S&P 500']] as const
).map(([name, sub]) => ({ name, sub, move: '-10.0%', tone: 'flat', values: [1, 2] }));
const HEIGHT_TILES_DAYS = HEIGHT_TILES.map((tile) => ({ ...tile, day: 'since Mon' }));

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
export function HomeMarkets() {
  const { read, retry } = useMarketsRead();
  const rows = read.status === 'stored' || read.status === 'recorded' ? read.card.rows : null;
  const { ready, lines } = useRegionLines(rows);
  return <SimpleMarkets read={rows && !ready ? { status: 'loading' } : read} lines={lines} onRetry={retry} />;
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
 * The words at a tile's top right, only where its figure is not a close from the day the card's second line gives:
 * "Now" for a market still trading (while the board is fresh; "Earlier" after that), "since Mon" for a move measured
 * from an earlier close than the day before, "Fri" for a close on another day this week, "4 Dec" for an older one.
 */
export function tileDay(row: WorldCardRow, freshUntil: string, nowMs: number, shared: string | null): string | undefined {
  if (row.trading) return nowMs < Date.parse(freshUntil) ? 'Now' : 'Earlier';
  if (row.since) return `since ${row.since.replace(/,/g, '').split(' ')[0]}`;
  if (!row.session || row.session === shared) return undefined;
  const words = dayLabel(row.session);
  return withinTheWeek(row.session, new Date(nowMs)) ? words.split(' ')[0] : words.replace(/^\S+ /, '');
}

/** The four tiles, always four: a region with no close read says so in place of its index, with no figure. */
export function marketTiles(rows: readonly WorldCardRow[], lines: RegionLines, freshUntil: string, nowMs: number): { tiles: MarketTile[]; shared: string | null; words: string | null } {
  const known = rows.filter((row) => row.index !== null && row.change !== null);
  const shared = sharedCloseDay(known);
  const { drawn, words } = sameSpan(known, lines);
  const tiles = REGIONS.map((region): MarketTile => {
    const row = known.find((entry) => entry.region === region);
    if (!row) return { name: REGION_LABEL[region], sub: 'No close read', move: '', tone: 'flat', href: TO };
    return {
      name: row.label,
      sub: row.index!,
      day: tileDay(row, freshUntil, nowMs, shared),
      move: row.change!,
      tone: row.tone,
      values: row.symbol ? drawn.get(row.symbol) : undefined,
      href: TO,
    };
  });
  return { tiles, shared, words };
}

/**
 * "Markets" on Home, as home-v3.html draws it (the founder approved it on 24 Dec 2026): one tile a region, each with
 * the one index that stands for it, its latest move, and its last 30 closes as a small line. A tile opens Updates,
 * which has the rest of every region.
 *
 * The second line says the day the moves are from, once. A tile from another day, or a market still trading, says so
 * on the tile. The last line says what the small lines cover and where the closes come from.
 *
 * The card is one height in every state, at every width: see `HEIGHT_TILES`.
 */
export function SimpleMarkets({ read, lines = {}, onRetry, nowMs }: { read: MarketsRead; lines?: RegionLines; onRetry?: () => void; nowMs?: number }) {
  const now = nowMs ?? Date.now();
  const stored = read.status === 'stored' || read.status === 'recorded';
  // Recorded closes are finished sessions, so none of them can be trading.
  const rows = !stored ? [] : read.status === 'stored' ? read.card.rows : read.card.rows.map((row) => ({ ...row, trading: false }));
  const { tiles, shared, words } = marketTiles(rows, lines, read.status === 'stored' ? read.card.freshUntil : '', now);
  const sub = read.status === 'loading' ? 'Reading the closes'
    : read.status === 'failed' ? 'Not read just now'
      : read.status === 'empty' ? 'No closes read yet'
        : shared ? closeDayWords(shared, now)
          : rows.some((row) => row.trading) ? 'Trading now' : undefined;
  return (
    <SimpleSection title="Markets" icon={Globe} group="discover" sub={sub} href={TO} linkLabel="Open Updates">
      <div data-markets-body className="grid py-[4px] [&>*]:col-start-1 [&>*]:row-start-1">
        <div aria-hidden className="invisible"><MarketTiles tiles={HEIGHT_TILES} label="" /></div>
        <div aria-hidden className="invisible"><MarketTiles tiles={HEIGHT_TILES_DAYS} label="" /></div>
        {read.status === 'loading' ? (
          <div aria-busy="true" className="grid grid-cols-2 grid-rows-2 gap-[8px]">
            {REGIONS.map((region) => <span key={region} aria-hidden data-skeleton className={`block ${SKELETON}`} />)}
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
      <p data-markets-foot className="min-h-[2lh] pb-[4px] pt-[4px] text-small text-ink-3">{stored && words ? `${words} · ${SOURCE}` : SOURCE}</p>
    </SimpleSection>
  );
}
