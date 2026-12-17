'use client';

import { DataMark } from '@/components/phone/DataLabel';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { MiniSparkline } from '@/components/ChartPrimitives';
import { SourceFavicon } from '@/components/SourceFavicon';
import { CHART_PACK_SAMPLE, COMMODITIES_EXTRA, ECONOMY, MARKETS, type MacroIndicator } from '@/lib/chart-pack';
import { COMMODITIES_BOARD, EXCHANGES_BOARD, MARKET_BOARD_SAMPLE, RATES_BOARD, type BoardItem } from '@/lib/market-board';
import { LocalTime } from '@/components/LocalTime';
import { SourceLine } from '@/components/ScreenKit';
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
    <section className="terminal-panel rounded-panel p-4" aria-label="Scan breakdown">
      <h2 className="text-body font-semibold text-ink">Setups across {seen.size} scanned {seen.size === 1 ? 'name' : 'names'}</h2>
      <p className="mt-1 text-xs text-ink-3">Lyra scan{newest > 0 && <> · Latest reading <LocalTime iso={new Date(newest).toISOString()} /></>}</p>
      <ul className="mt-4 space-y-3">
        {[...counts].sort((a, b) => b[1] - a[1]).map(([status, count]) => (
          <li key={status}>
            <span className="flex items-baseline justify-between gap-2 text-sub text-ink-2">
              {statusLabel(status)} <span className="font-semibold tabular-nums text-ink">{count}</span>
            </span>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-well" aria-hidden>
              <div className="h-full rounded-full bg-blue" style={{ width: `${count / seen.size * 100}%` }} />
            </div>
          </li>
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

/**
 * The inline "Economy page" link (row 621). As an inline-flex 44px box it stretched the line it sat on,
 * so its sentence broke with a tall gap. It stays inline on the sentence's own line height; the 15px of
 * padding above and below makes a tap area about 44px tall, and padding on an inline box does not change
 * the line box. The global touch rule skips links inside a paragraph, so this padding is the tap area.
 */
const ECONOMY_LINK = 'inline py-[15px] font-semibold text-accent underline underline-offset-2 [box-decoration-break:clone]';

/**
 * Honest body for the macro tabs outside the demo tour - no sample boards on live/solo. It says what is true per
 * tab: the Australian economy figures ARE live (ABS and RBA, the same source the Economy page reads), so that tab
 * points there; the markets and commodities charts are the part that is not connected.
 */
function FeedsNotConnected({ tab }: { tab: 'Economy' | 'Markets' | 'Commodities' }) {
  return (
    <section className="terminal-panel rounded-panel p-4">
      {tab === 'Economy' ? (
        <p className="text-xs text-ink-2">
          Live ABS and RBA figures are on the{' '}
          <Link href="/economy" className={ECONOMY_LINK}>
            Economy page
          </Link>
          : growth, living standards, jobs, inflation and the cash rate. No sample charts are shown here as market data.
        </p>
      ) : (
        <p className="text-xs text-ink-2">
          {tab === 'Markets'
            ? 'Market charts (yield curves, credit, volatility, global indices) are not connected yet. The RBA cash rate is live on the '
            : 'Commodity charts are not connected yet. Australian inflation and the cash rate are live on the '}
          <Link href="/economy" className={ECONOMY_LINK}>
            Economy page
          </Link>
          . Lyra shows nothing here rather than sample charts dressed as market data.
        </p>
      )}
    </section>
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
    <div className="space-y-3">
      <Chips label="Charts" value={tab} onChange={(t) => { setChosenTab(true); setTab(t); }}
        options={TABS.map((t) => ({ value: t, label: TAB_LABEL[t] }))} />

      {tab === 'Portfolio' && portfolio}

      {tab === 'Economy' && !showSampleBoards && (hasEconomyCharts(economy) ? <EconomyCharts indicators={economy} /> : <FeedsNotConnected tab="Economy" />)}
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
          <FeedsNotConnected tab="Markets" />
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
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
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

      {tab === 'Commodities' && !showSampleBoards && <FeedsNotConnected tab="Commodities" />}
      {tab === 'Commodities' && showSampleBoards && (
        <section className="terminal-panel space-y-2 rounded-panel p-3">
          <Heading>Energy, metals & materials</Heading>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {[...COMMODITIES_BOARD, ...COMMODITIES_EXTRA].map((i) => (
              <PriceTile key={i.key} item={i} />
            ))}
          </div>
          <SampleNote />
        </section>
      )}

      {tab !== 'Portfolio' && !showSampleBoards && <SourceLine words="Nothing is drawn here until it is real data." />}
    </div>
  );
}
