'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { TrendingUp } from 'lucide-react';
import { kitLabelClass, Notice, PlainRow, TextAction } from '@/components/ScreenKit';
import { MarketTiles, TilesOutline, type MarketTile } from '@/components/ScreenKitCharts';
import { Sentences } from '@/components/Sentences';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { useWorldRead, type WorldRead } from '@/lib/use-world-read';
import { closeDayWords, datedClose, REGION_LINE_DAYS, sharedCloseDay, tileDay, type RegionLine, type WorldCardRow } from '@/lib/world/text';

/** The regions a stored board has, so the loading card holds the same height. */
const REGIONS = 4;
/** The figures wait this long for their small lines, then stand without them. */
export const LINES_WAIT_MS = 3_000;
/** Lines recorded for less than the full span may start this many days apart and still share one sentence. */
const START_SLACK_DAYS = 5;
const DAY_MS = 86_400_000;

type Lines = Record<string, RegionLine | null>;

/** The recorded closes behind each tile's small line. Empty when none could be read: the figures then stand alone. */
function useRegionLines(rows: WorldCardRow[] | null): { ready: boolean; lines: Lines } {
  const symbols = [...new Set((rows ?? []).flatMap((row) => (row.symbol ? [row.symbol] : [])))].sort().join(',');
  const [answer, setAnswer] = useState<{ symbols: string; lines: Lines } | null>(null);
  useEffect(() => {
    if (!symbols) return undefined;
    let live = true;
    const settle = (lines: Lines) => {
      if (live) setAnswer((kept) => (kept?.symbols === symbols ? kept : { symbols, lines }));
    };
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      controller.abort();
      settle({});
    }, LINES_WAIT_MS);
    fetch(`/api/updates/world/lines?symbols=${encodeURIComponent(symbols)}`, { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => (response.ok ? ((await response.json()) as { ok?: boolean; lines?: Lines }) : null))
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
 * Home's Markets card. It mounts, and asks, only while the reader has the card on. `whenNone` stands in its place
 * where no board and no closes are kept at all (Lyra run on your own machine with no database).
 */
export function HomeMarkets({ whenNone = null }: { whenNone?: ReactNode }) {
  const { read, retry } = useWorldRead();
  const rows = read.status === 'stored' || read.status === 'recorded' ? read.card.rows : null;
  const { ready, lines } = useRegionLines(rows);
  if (read.status === 'empty') return whenNone;
  return <SimpleMarkets read={rows && !ready ? { status: 'loading' } : read} lines={lines} onRetry={retry} />;
}

const at = (day: string) => Date.parse(`${day}T00:00:00Z`);

/**
 * The lines that can share the card's one sentence about their span, and that sentence. A line that covers fewer
 * days than the rest is not drawn beside them: the same width would stand for fewer days.
 */
function sameSpan(rows: WorldCardRow[], lines: Lines): { drawn: Map<string, number[]>; words: string | null } {
  const all = rows.flatMap((row) => (row.symbol && lines[row.symbol] ? [lines[row.symbol]!] : [])).filter((line) => line.closes.length >= 2);
  if (all.length === 0) return { drawn: new Map(), words: null };
  const full = all.filter((line) => (at(line.to) - at(line.from)) / DAY_MS >= REGION_LINE_DAYS);
  const first = all.reduce((earliest, line) => (line.from < earliest ? line.from : earliest), all[0]!.from);
  const kept = full.length > 0 ? full : all.filter((line) => (at(line.from) - at(first)) / DAY_MS <= START_SLACK_DAYS);
  const since = new Date(at(first)).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return { drawn: new Map(kept.map((line) => [line.symbol, line.closes])), words: full.length > 0 ? `lines show ${REGION_LINE_DAYS} days` : `lines start ${since}` };
}

/** The rest of one region under the tiles. An index from another day than its tile says so. */
function RestOfRegion({ row }: { row: WorldCardRow }) {
  return (
    <div role="group" aria-label={`More in ${row.label}`}>
      <h3 className={kitLabelClass}>{`More in ${row.label}`}</h3>
      <ul>
        {(row.rest ?? []).map((index) => (
          <PlainRow key={index.name} name={index.name} value={index.change} tone={index.tone} second={index.session === row.session ? undefined : datedClose(index.session)} />
        ))}
      </ul>
    </div>
  );
}

/**
 * "Markets" on Home, as home-v3.html draws it (the founder approved it on 24 Dec 2026): one tile a region, each
 * with the one index that stands for it, its latest move, and its last 30 days as a small line. A tile opens the
 * rest of its region under the tiles (the Nasdaq 100 and the Dow are behind United States), and the card's arrow
 * opens Updates, which has every market.
 *
 * The second line says the day the moves are from, once. A tile from another day, or a market still trading, says
 * so on the tile. A region with no close read has no tile and is named under them.
 */
export function SimpleMarkets({ read, lines, onRetry, nowMs }: { read: Exclude<WorldRead, { status: 'empty' }>; lines: Lines; onRetry?: () => void; nowMs?: number }) {
  const [open, setOpen] = useState<string | null>(null);
  const card = (sub: string | undefined, children: ReactNode) => (
    <SimpleSection title="Markets" icon={TrendingUp} group="discover" sub={sub} href="/updates" linkLabel="Open Updates">
      {children}
    </SimpleSection>
  );
  if (read.status === 'loading') {
    return card(undefined, (
      <div aria-busy="true" className="py-1">
        <TilesOutline count={REGIONS} />
        <span className="sr-only">Reading the markets</span>
      </div>
    ));
  }
  if (read.status === 'failed') {
    return card(undefined, (
      <div className="grid justify-items-start gap-[4px] py-1">
        <Notice kind="trouble" headline="The markets could not be read just now." />
        {onRetry ? <TextAction label="Try again" onClick={onRetry} /> : null}
      </div>
    ));
  }

  const now = nowMs ?? Date.now();
  const freshUntil = read.status === 'stored' ? read.card.freshUntil : '';
  // Recorded closes are finished sessions, so none of them can be trading.
  const rows = read.card.rows.map((row) => (read.status === 'stored' ? row : { ...row, trading: false }));
  const known = rows.filter((row) => row.index !== null && row.change !== null);
  const unread = rows.filter((row) => !known.includes(row)).map((row) => row.label);
  const shared = sharedCloseDay(known);
  const { drawn, words } = sameSpan(known, lines);
  const tiles = known.map((row): MarketTile => {
    const tile = {
      name: row.label,
      sub: row.index!,
      day: tileDay(row, freshUntil, now, shared),
      move: row.change!,
      tone: row.tone,
      values: row.symbol ? drawn.get(row.symbol) : undefined,
    };
    // A region whose other indexes were not read has nothing to open here, so its tile opens Updates.
    return row.rest?.length ? { ...tile, open: open === row.region, onOpen: () => setOpen((was) => (was === row.region ? null : row.region)) } : { ...tile, href: '/updates' };
  });
  const opened = known.find((row) => row.region === open && row.rest?.length);
  const sub = [shared ? closeDayWords(shared, now) : null, words].filter(Boolean).join(' · ');
  return card(sub || undefined, (
    <div className="grid gap-[8px] py-1">
      <MarketTiles tiles={tiles} label="Markets by region" />
      {opened ? <RestOfRegion row={opened} /> : null}
      <p className="text-xs text-ink-3">
        <Sentences plain headline="Daily closes from Yahoo Finance." lines={unread.length > 0 ? [`No close read for ${unread.join(' or ')}.`] : []} />
      </p>
    </div>
  ));
}
