'use client';

import { DataMark } from '@/components/phone/DataLabel';
import { useEffect, useState, type ReactNode } from 'react';
import { MiniSparkline } from '@/components/ChartPrimitives';
import { SourceFavicon } from '@/components/SourceFavicon';
import { CHART_PACK_SAMPLE, COMMODITIES_EXTRA, ECONOMY, MARKETS, type MacroIndicator } from '@/lib/chart-pack';
import { COMMODITIES_BOARD, EXCHANGES_BOARD, MARKET_BOARD_SAMPLE, RATES_BOARD, type BoardItem } from '@/lib/market-board';
import { LocalTime } from '@/components/LocalTime';
import { Action, Notice, PlainRow, SourceLine } from '@/components/ScreenKit';
import { Chips } from '@/components/ScreenKitForms';
import type { SignalRow, SignalStatus } from '@/types/scanner';
import type { EconomyIndicator } from '@/lib/economy/types';
import { EconomyCharts, hasEconomyCharts } from '@/components/charts/EconomyCharts';
import { formatSignedPercent, statusLabel, toneClass } from '@/lib/format';

function ScanBreakdown({ signals }: { signals: SignalRow[] }) {
  const counts = new Map<SignalStatus, number>();
  const seen = new Set<string>();
  let newest = 0;
  for (const signal of signals) {
    if (signal.sample || !signal.symbol || seen.has(signal.symbol) || !Number.isFinite(signal.score)) continue;
    seen.add(signal.symbol);
    counts.set(signal.status, (counts.get(signal.status) ?? 0) + 1);
    const timestamp = Date.parse(signal.lastUpdated);
    if (timestamp > newest) newest = timestamp;
  }
  if (!seen.size) return null;
  return (
    <section className="terminal-panel rounded-panel px-4 pb-[8px] pt-[16px]" aria-label="Scan breakdown">
      <h2 className="text-body font-semibold text-ink">Setups across {seen.size} scanned {seen.size === 1 ? 'name' : 'names'}</h2>
      <p className="mt-1 text-xs text-ink-3">Lyra scan{newest > 0 && <> · Latest reading <LocalTime iso={new Date(newest).toISOString()} /></>}</p>
      <ul>
        {[...counts].sort((a, b) => b[1] - a[1]).map(([status, count]) => (
          <PlainRow key={status} name={statusLabel(status)} value={String(count)} progress={count / seen.size} />
        ))}
      </ul>
    </section>
  );
}

const TABS = ['Economy', 'Portfolio', 'Markets', 'Commodities'] as const;
/** The tab for your own holdings is called "Your book" on screen. */
const TAB_LABEL: Record<(typeof TABS)[number], string> = { Economy: 'Economy', Portfolio: 'Your book', Markets: 'Markets', Commodities: 'Commodities' };
export type Tab = (typeof TABS)[number];

/** Per-tile provenance chip - these boards are authored sample sets (demo tour only). */
function SampleChip() {
  return <DataMark kind="sample" />;
}

function MacroTile({ ind }: { ind: MacroIndicator }) {
  const arrow = ind.direction === 'up' ? '▲' : ind.direction === 'down' ? '▼' : '–';
  return (
    <div className="rounded-cell border border-line bg-panel p-2">
      <div className="flex items-center justify-between gap-1">
        <span className="truncate text-xs font-semibold text-ink">{ind.label}</span>
        <SampleChip />
        <span className="shrink-0 rounded border border-line-strong bg-chrome px-1 py-0.5 font-mono text-xs uppercase tracking-[0.1em] text-ink-3">{ind.region}</span>
      </div>
      <MiniSparkline values={ind.series} color="#7fb0ff" height={24} />
      <div className="mt-0.5 flex items-baseline justify-between gap-1">
        <span className="font-mono text-[13px] font-semibold text-ink-title">{ind.value}</span>
        <span className="font-mono text-xs text-ink-3">{arrow} {ind.delta}</span>
      </div>
      <p className="mt-0.5 text-xs leading-snug text-ink-3">{ind.note}</p>
    </div>
  );
}

function PriceTile({ item }: { item: BoardItem }) {
  return (
    <div className="rounded-cell border border-line bg-panel p-2">
      <div className="flex items-center justify-between gap-1">
        <span className="truncate text-xs font-semibold text-ink">{item.label}</span>
        <SampleChip />
        <span className={`shrink-0 font-mono text-xs ${toneClass(item.changePct)}`}>{formatSignedPercent(item.changePct)}</span>
      </div>
      <MiniSparkline values={item.series} color={item.changePct >= 0 ? '#43d18b' : '#ff6b6b'} height={24} />
      <div className="mt-0.5 flex items-center justify-between gap-1 font-mono text-xs">
        <span className="text-ink-title">{item.value}</span>
        <span className="truncate text-ink-3">{item.meta}</span>
      </div>
    </div>
  );
}

function Heading({ children }: { children: ReactNode }) {
  return <p className="mb-1.5 text-sub font-semibold text-ink">{children}</p>;
}

function SampleNote() {
  // Reads BOTH sample flags: the market-board grids carry their own flag, so flipping
  // CHART_PACK_SAMPLE for live FRED data can never silently strip the disclosure from
  // still-sample exchange/rate prices (2026-08-14 audit).
  if (!CHART_PACK_SAMPLE && !MARKET_BOARD_SAMPLE) return null;
  return (
    <p className="border-t border-line pt-1.5 font-mono text-xs text-ink-3">
      Illustrative sample series until live FRED / RBA / market feeds wire in. Research context, never advice.
    </p>
  );
}

/** What is not drawn on a tab, and which figures the Economy page has instead. */
const NOT_DRAWN = {
  Economy: { headline: 'No charts yet.', lines: ['The figures are on the Economy page.'] },
  Markets: { headline: 'No market charts yet.', lines: ['Yield curves, credit, volatility and global indices are not connected.', 'The RBA cash rate is on the Economy page.'] },
  Commodities: { headline: 'No commodity charts yet.', lines: ['Commodity prices are not connected here.', 'Australian inflation and the cash rate are on the Economy page.'] },
} as const;

/**
 * explore-charts.html frame 2, for a tab with nothing to draw outside the demo tour: no sample board on live
 * or Solo. The ABS and RBA figures are real, so every tab points at them.
 */
function NoCharts({ tab }: { tab: keyof typeof NOT_DRAWN }) {
  const { headline, lines } = NOT_DRAWN[tab];
  return (
    <>
      <Notice headline={headline} lines={[...lines]} />
      <Action quiet wide href="/economy">Open Australia&apos;s economy</Action>
      <SourceLine words="Nothing is drawn here until it is real data" />
    </>
  );
}

/**
 * Charts tabs - an RBA/FRED-style chart pack. Portfolio (your book, passed in from the
 * server) plus macro tabs: Economy (growth/inflation/labour), Markets (curves, credit,
 * volatility, indices, policy rates), and Commodities. Mobile-first: swipe the tab row.
 */
export function ChartsTabs({ portfolio, signals = [], pageMode = 'demo', defaultTab = 'Portfolio', economy }: { portfolio: ReactNode; signals?: SignalRow[]; pageMode?: 'demo' | 'solo' | 'supabase'; defaultTab?: Tab; economy?: EconomyIndicator[] }) {
  const [tab, setTab] = useState<Tab>(defaultTab);
  const [chosenTab, setChosenTab] = useState(false);
  // Solo's device book arrives after the first render. Follow its real empty/full
  // state until the reader has chosen a tab, then respect that choice.
  useEffect(() => {
    if (!chosenTab) setTab(defaultTab);
  }, [chosenTab, defaultTab]);
  // The macro tabs are authored sample boards - they render only on the demo tour,
  // chipped per tile; live/solo pages state the missing feeds honestly (2026-08-14).
  const showSampleBoards = pageMode === 'demo';

  return (
    <div className="space-y-[12px]">
      <Chips label="Charts" value={tab} onChange={(t) => { setChosenTab(true); setTab(t); }}
        options={TABS.map((t) => ({ value: t, label: TAB_LABEL[t] }))} />

      {tab === 'Portfolio' && portfolio}

      {tab === 'Economy' && !showSampleBoards && (hasEconomyCharts(economy) ? <EconomyCharts indicators={economy} /> : <NoCharts tab="Economy" />)}
      {tab === 'Economy' && showSampleBoards && (
        <section className="terminal-panel space-y-2 rounded-panel p-3">
          <Heading>Growth, inflation & labour</Heading>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {ECONOMY.map((i) => (
              <MacroTile key={i.key} ind={i} />
            ))}
          </div>
          <SampleNote />
        </section>
      )}

      {tab === 'Markets' && !showSampleBoards && (
        <>
          <ScanBreakdown signals={signals} />
          <NoCharts tab="Markets" />
        </>
      )}
      {tab === 'Markets' && showSampleBoards && (
        <section className="terminal-panel space-y-3 rounded-panel p-3">
          <div>
            <Heading>Rates, curves, credit & volatility</Heading>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {MARKETS.map((i) => (
                <MacroTile key={i.key} ind={i} />
              ))}
            </div>
          </div>
          <div>
            <Heading>Global exchanges</Heading>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {EXCHANGES_BOARD.map((i) => (
                <PriceTile key={i.key} item={i} />
              ))}
            </div>
          </div>
          <div>
            <Heading>Policy rates</Heading>
            <div className="grid gap-2 sm:grid-cols-3">
              {RATES_BOARD.map((rate) => (
                <a key={rate.key} href={rate.sourceUrl} target="_blank" rel="noreferrer" className="rounded-cell border border-line bg-panel p-2 transition hover:border-line-hair">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold text-ink">{rate.label}</span>
                    <SampleChip />
                    <span className={`shrink-0 font-mono text-xs ${rate.direction === 'down' ? 'text-positive' : rate.direction === 'up' ? 'text-negative' : 'text-ink-3'}`}>{rate.change}</span>
                  </div>
                  <p className="mt-0.5 font-mono text-sm font-semibold text-ink-title">{rate.value}</p>
                  <p className="mt-0.5 text-xs leading-snug text-ink-3">{rate.implication}</p>
                  {/* The link INVITES checking the source - it does not attribute the sample
                      value to the institution (2026-08-14 audit). */}
                  <p className="mt-1 flex items-center gap-1 font-mono text-xs text-ink-3">
                    <SourceFavicon domain={new URL(rate.sourceUrl).hostname} sourceName={rate.source} /> check the live rate at {rate.source}
                  </p>
                </a>
              ))}
            </div>
          </div>
          <SampleNote />
        </section>
      )}

      {tab === 'Commodities' && !showSampleBoards && <NoCharts tab="Commodities" />}
      {tab === 'Commodities' && showSampleBoards && (
        <section className="terminal-panel space-y-2 rounded-panel p-3">
          <Heading>Energy, metals & materials</Heading>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {[...COMMODITIES_BOARD, ...COMMODITIES_EXTRA].map((i) => (
              <PriceTile key={i.key} item={i} />
            ))}
          </div>
          <SampleNote />
        </section>
      )}

    </div>
  );
}
