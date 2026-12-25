'use client';

import { useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Check, HardDrive, Search, X } from 'lucide-react';
import type { DashboardData, TickerSetting } from '@/types/scanner';
import { DataUnavailable } from '@/components/DataUnavailable';
import { TickerLogo } from '@/components/TickerLogo';
import { sortedTableRows, type TableSort } from '@/components/tables/heading';
import { Action, HeadlineFigure, ICON, ListCard, Notice, PlainRow, SourceLine, Tag } from '@/components/ScreenKit';
import { ChartKeys, SplitBar } from '@/components/ScreenKitCharts';
import { scanCoverageLine } from '@/lib/scan-coverage';
import { Chips, Sheet } from '@/components/ScreenKitForms';

interface SettingsPanelProps {
  data: DashboardData;
  /** The rows to the other settings pages. "Where your data lives" joins them, since it opens here. */
  navigation?: ReactNode;
}

type SortKey = 'symbol' | 'companyName' | 'sector' | 'industry' | 'exchange';
type Direction = 'ascending' | 'descending';
const SORTS: { value: 'default' | SortKey; label: string }[] = [
  { value: 'default', label: 'Default order' },
  { value: 'symbol', label: 'Ticker' },
  { value: 'companyName', label: 'Company' },
  { value: 'sector', label: 'Sector' },
  { value: 'industry', label: 'Industry' },
  { value: 'exchange', label: 'Exchange' },
];
const DIRECTIONS: { value: Direction; label: string }[] = [
  { value: 'ascending', label: 'A to Z' },
  { value: 'descending', label: 'Z to A' },
];

/** The first few names; "Show all" opens the rest. A search shows every match. */
const FIRST = 5;

const known = (value?: string | null) => (value && value.trim() && value.trim().toLowerCase() !== 'unknown' ? value.trim() : null);

/** How many sectors get a part of their own on the bar; the rest, and names with no known sector, are Other. */
const OWN_PARTS = 4;

/** The names by sector, largest first, then Other. Nothing when they do not span more than one. */
function sectorsOf(rows: TickerSetting[]): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const { sector } of rows) {
    const name = known(sector);
    if (name && name !== 'Other') counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  if (counts.size < 2) return [];
  const own = [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, OWN_PARTS);
  const other = rows.length - own.reduce((sum, { count }) => sum + count, 0);
  return other > 0 ? [...own, { name: 'Other', count: other }] : own;
}

export function SettingsPanel({ data, navigation }: SettingsPanelProps) {
  const [dataOpen, setDataOpen] = useState(false);
  // No database: there is no worker or scan list, only the names scored from daily prices.
  const solo = data.mode !== 'supabase';
  const scored = new Set(data.signals.filter((signal) => !signal.sample).map((signal) => signal.symbol));
  // An account says what it scans in one line; the long list is behind one fold (row 438, V4-075).
  const paused = data.tickers.filter((ticker) => !ticker.isActive).length;
  // The scan reads names that are both active and switched on for it - the count the worker reports.
  const unscanned = data.tickers.filter((ticker) => ticker.isActive && ticker.scanEnabled === false).length;
  const enabled = data.tickers.length - paused - unscanned;
  return (
    <section className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_360px]">
      {data.unavailable ? <div data-scan-unavailable><DataUnavailable what="the scan list" /></div> : <ScanList
        solo={solo}
        rows={data.tickers}
        scored={scored}
        enabled={enabled}
        paused={paused}
        unscanned={unscanned}
        coverage={scanCoverageLine(data.latestRun?.coverage)}
      />}

      {/* account-scan-list-v3.html: the count and the names first, then the rows to the other settings. */}
      <aside className="space-y-3">
        <ListCard label="More settings">
          {navigation}
          <PlainRow name="Where your data lives" icon={HardDrive} onClick={() => setDataOpen(true)} chevron />
        </ListCard>
        <Sheet open={dataOpen} title="Where your data lives" onClose={() => setDataOpen(false)}>
          <p className="text-sub text-ink-2">
            {solo
              ? "This build has no database. Your holdings and watchlist are saved in this browser only. Lyra looks up prices and splits by ticker symbol. If you add the Daily brief to Home, it sends our server a short summary of your book when it opens. When you ask the AI a question, your book goes with it if you use your own key; with Lyra's free model it goes only after you tick Include my book, which is off until you do. A trade you type into the chat is sent to our server to be read."
              : "RSI, MACD, scores, action states, portfolio risk, watchlist triggers, and alerts are worked out by Lyra's scanner, not on this screen."}
          </p>
          <p className="mt-[8px] text-sub text-ink-2">
            Your name, AI key and notifications are in{' '}
            <Link href="/account" className="inline-flex min-h-11 items-center font-medium text-accent underline-offset-2 hover:underline">
              Account settings
            </Link>
            .
          </p>
        </Sheet>
      </aside>

      {/* Solo's foot comes last on a phone, under both columns. */}
      {solo && (
        <div className="lg:col-span-2">
          <SourceLine words="Solo scores the names it has daily prices for." />
        </div>
      )}
    </section>
  );
}

/**
 * The scan list as account-scan-list-v3.html draws it: the count with a bar of what kind of names they are,
 * then a search, a filter, and rows. Nothing the old sortable table did is gone: every name is a row and the
 * sort is one menu. A name that is scanned (or scored every day, on Solo) carries a tick; only the others
 * (on its page, paused, not scanned) carry a word, so the exceptions stand out.
 */
function ScanList({ solo, rows, scored, enabled, paused, unscanned, coverage }: {
  solo: boolean;
  rows: TickerSetting[];
  scored: Set<string>;
  enabled: number;
  paused: number;
  unscanned: number;
  /** "All 99 scored on the last scan", for an account; null when the counts are unavailable. */
  coverage: string | null;
}) {
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'in' | 'all'>('in');
  const [sortId, setSortId] = useState<'default' | SortKey>('default');
  const [direction, setDirection] = useState<Direction>('ascending');
  const [openAll, setOpenAll] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);

  const isIn = (ticker: TickerSetting) => (solo ? scored.has(ticker.symbol) : ticker.isActive && ticker.scanEnabled !== false);
  const inRows = rows.filter(isIn);
  const outside = rows.length - inRows.length;
  const status = (ticker: TickerSetting) => (solo ? (scored.has(ticker.symbol) ? 'Daily' : 'On its page') : !ticker.isActive ? 'Paused' : ticker.scanEnabled === false ? 'Not scanned' : 'Scanned');

  // The sector is worth a place on a row, and in the sort menu, only once the list spans more than one.
  const manySectors = new Set(rows.map((ticker) => known(ticker.sector)).filter(Boolean)).size > 1;
  const sortOptions = SORTS.filter((item) => manySectors || item.value !== 'sector');
  const chosen = sortOptions.find((item) => item.value === sortId && item.value !== 'default');
  const sort: TableSort<SortKey> = chosen && chosen.value !== 'default' ? { key: chosen.value, direction } : null;
  const needle = query.trim().toLowerCase();
  const shown = useMemo(() => {
    // A search reaches every name, so none is hidden behind the chip.
    const pool = view === 'in' && outside > 0 && !needle ? inRows : rows;
    const matched = needle ? pool.filter((ticker) => `${ticker.symbol} ${ticker.companyName}`.toLowerCase().includes(needle)) : pool;
    return sortedTableRows(matched, sort, (ticker, key) => known(ticker[key]));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, view, needle, sortId, direction, outside]);
  const visible = needle || openAll ? shown : shown.slice(0, FIRST);

  // Solo scores every listed name: these every day for Radar, the rest on their own pages (and on Updates).
  const inWord = solo ? 'Every day' : 'Scanned';
  // Solo scores the names it has daily prices for, so scoring none means they did not arrive.
  const notLoaded = solo && inRows.length === 0;
  // The button says the whole choice, so A to Z and Z to A read differently: "company, Z to A".
  const sortWord = chosen ? `${chosen.label.toLowerCase()}, ${direction === 'ascending' ? 'A to Z' : 'Z to A'}` : 'default';
  const sectors = solo ? [] : sectorsOf(inRows);

  return (
    <div className="space-y-3">
      {notLoaded ? null : <section className="terminal-panel rounded-panel p-4" aria-label="Scan list">
        {/* The figure below says the count; a screen reader hears it once, here and not twice. */}
        <h2 className="sr-only">Scan list</h2>
        <HeadlineFigure
          label={solo ? 'Scored every day' : 'What Lyra scans'}
          value={String(solo ? inRows.length : enabled)}
          unit={(solo ? inRows.length : enabled) === 1 ? 'name' : 'names'}
        />
        {!solo && (coverage || paused > 0 || unscanned > 0) ? (
          // The figure above says the count; this says only what it does not.
          <p className="mt-2 text-xs leading-5 text-ink-3">
            {coverage ? <span data-scan-scored>{coverage}</span> : null}
            {coverage && (paused > 0 || unscanned > 0) ? ' · ' : null}
            {paused > 0 || unscanned > 0 ? <span data-scan-summary>{[paused > 0 ? `${paused} paused` : '', unscanned > 0 ? `${unscanned} on file, not scanned` : ''].filter(Boolean).join(' · ')}</span> : null}
          </p>
        ) : null}
        {sectors.length > 0 ? (
          <div className="mt-[12px] grid gap-[8px]">
            <SplitBar
              label={`By sector: ${sectors.map(({ name, count }) => `${name} ${count}`).join(', ')}`}
              parts={sectors.map(({ name, count }, place) => ({ name, share: count, tone: name === 'Other' ? 'other' : place }))}
            />
            <ChartKeys label="Names by sector" keys={sectors.map(({ name, count }, place) => ({ name, value: String(count), slot: name === 'Other' ? 'other' : place }))} />
          </div>
        ) : null}
        {solo && outside > 0 ? (
          <div className="mt-[12px] grid gap-[8px]">
            <SplitBar
              label={`${inRows.length} scored every day, ${outside} on ${outside === 1 ? 'its own page' : 'their own pages'}`}
              parts={[{ name: 'Every day', share: inRows.length, tone: 'other' }, { name: 'On their own pages', share: outside, tone: 'off' }]}
            />
            <ul data-scan-summary aria-label="How they are scored" className="flex flex-wrap gap-x-[12px] gap-y-[4px] text-small text-ink-2">
              <li className="inline-flex min-h-[24px] items-center gap-[6px]">
                <span aria-hidden className="h-[10px] w-[10px] shrink-0 rounded-full bg-ink-3" />
                <span className="font-semibold text-ink">Every day</span> <span className="tabular-nums">{inRows.length}</span>
              </li>
              <li className="inline-flex min-h-[24px] items-center gap-[6px]">
                <span aria-hidden className="h-[10px] w-[10px] shrink-0 rounded-full border-2 border-line-strong" />
                <span className="font-semibold text-ink">{outside === 1 ? 'On its own page' : 'On their own pages'}</span> <span className="tabular-nums">{outside}</span>
              </li>
            </ul>
          </div>
        ) : null}
      </section>}

      {notLoaded ? (
        <div className="space-y-2">
          <Notice kind="trouble" headline="The list did not load" lines={['No names to show right now.', 'Your holdings and watchlist are not affected.']} />
          <Action quiet onClick={() => window.location.reload()}>Try again</Action>
        </div>
      ) : (<>
      <div className="flex min-h-11 items-center gap-2 rounded border border-line-strong bg-panel px-2">
        <Search size={14} className="text-ink-3" aria-hidden />
        <input
          type="text"
          placeholder="Find a name"
          aria-label="Find a name"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="min-h-11 min-w-0 flex-1 bg-transparent text-sub text-ink placeholder-ink-3 outline-none"
        />
        {query && (
          <button type="button" onClick={() => setQuery('')} aria-label="Clear search" className="-my-2 -mr-2 grid h-11 w-11 shrink-0 place-items-center rounded hover:bg-blue-tint">
            <X size={14} className="text-ink-3" aria-hidden />
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-[8px]">
      {outside > 0 && (
        <Chips
          label="Which names"
          value={view}
          onChange={(next) => { setView(next); setOpenAll(false); }}
          options={[{ value: 'in', label: inWord }, { value: 'all', label: `All ${rows.length}` }]}
        />
      )}

        <Action quiet onClick={() => setSortOpen(true)}>{`Sort: ${sortWord}`}</Action>
      </div>
      <Sheet open={sortOpen} title="Sort" onClose={() => setSortOpen(false)}>
        <Chips label="Direction" value={direction} onChange={setDirection} options={DIRECTIONS} />
        <ul>
          {sortOptions.map((item) => (
            <li key={item.value} className="border-b border-line last:border-b-0">
              <button
                type="button"
                aria-pressed={item.value === sortId}
                onClick={() => { setSortId(item.value); setSortOpen(false); }}
                className={`flex min-h-11 w-full items-center justify-between gap-3 py-2 text-left text-body ${item.value === sortId ? 'font-semibold text-blue-info' : 'text-ink'}`}
              >
                {item.label}
                {item.value === sortId ? <Check aria-hidden size={ICON.body} strokeWidth={ICON.stroke} className="shrink-0 text-blue-info" /> : null}
              </button>
            </li>
          ))}
        </ul>
      </Sheet>

      {shown.length === 0 ? (
        <section aria-label="Names" className="terminal-panel grid gap-[12px] rounded-panel p-[16px]">
          <p className="text-body text-ink-2">{needle ? `No names match "${query.trim()}".` : 'No names to show right now.'}</p>
          {needle ? <Action quiet wide onClick={() => setQuery('')}>Clear search</Action> : null}
        </section>
      ) : (
        <section aria-label="Names" className="terminal-panel rounded-panel px-4">
          <ul>
            {visible.map((ticker) => {
              // A sector, industry or exchange the data does not have is left out, never the word Unknown.
              const facts = [ticker.companyName, manySectors ? known(ticker.sector) : null, known(ticker.industry), known(ticker.exchange)].filter(Boolean);
              const state = status(ticker);
              return (
                <li key={ticker.symbol} className="flex min-h-[52px] items-center gap-3 border-b border-line py-2 last:border-b-0" data-name={ticker.symbol}>
                  <TickerLogo symbol={ticker.symbol} companyName={ticker.companyName} size={32} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-body font-semibold text-ink">{ticker.symbol}</span>
                    <span className="block text-xs text-ink-3 [overflow-wrap:anywhere]">{facts.join(' · ')}</span>
                  </span>
                  <span className="shrink-0 text-ink-3" data-status>
                    {isIn(ticker) ? (
                      <>
                        <Check aria-hidden size={ICON.body} strokeWidth={ICON.stroke} />
                        <span className="sr-only">{state}</span>
                      </>
                    ) : (
                      <Tag kind="plain">{state}</Tag>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {!needle && !openAll && shown.length > FIRST && <Action quiet wide onClick={() => setOpenAll(true)}>{`Show all ${shown.length}`}</Action>}
      </>)}
    </div>
  );
}
