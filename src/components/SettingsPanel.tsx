'use client';

import { useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { KeyRound, Search, X } from 'lucide-react';
import type { DashboardData, TickerSetting } from '@/types/scanner';
import { TickerLogo } from '@/components/TickerLogo';
import { scanTimeframe } from '@/lib/format';
import { sortedTableRows, type TableSort } from '@/components/tables/heading';
import { Action, HeadlineFigure } from '@/components/ScreenKit';
import { Chips } from '@/components/ScreenKitForms';

interface SettingsPanelProps {
  data: DashboardData;
  /** The view and navigation choices. The page supplies them, because they come from cookies. */
  navigation?: ReactNode;
}

type SortKey = 'symbol' | 'companyName' | 'sector' | 'industry' | 'exchange';
const SORTS: { value: string; label: string; sort: TableSort<SortKey> }[] = [
  { value: 'default', label: 'Default order', sort: null },
  ...([['symbol', 'Ticker'], ['companyName', 'Company'], ['sector', 'Sector'], ['industry', 'Industry'], ['exchange', 'Exchange']] as const).flatMap(([key, name]) => [
    { value: `${key}:ascending`, label: `${name}, A to Z`, sort: { key, direction: 'ascending' as const } },
    { value: `${key}:descending`, label: `${name}, Z to A`, sort: { key, direction: 'descending' as const } },
  ]),
];

/** The first few names; "Show all" opens the rest. A search shows every match. */
const FIRST = 5;

const known = (value?: string | null) => (value && value.trim() && value.trim().toLowerCase() !== 'unknown' ? value.trim() : null);

export function SettingsPanel({ data, navigation }: SettingsPanelProps) {
  // No database: there is no worker or scan list, only the names scored from daily prices.
  const solo = data.mode !== 'supabase';
  const scored = new Set(data.signals.filter((signal) => !signal.sample).map((signal) => signal.symbol));
  // An account says what it scans in one line; the long list is behind one fold (row 438, V4-075).
  const paused = data.tickers.filter((ticker) => !ticker.isActive).length;
  // The scan reads names that are both active and switched on for it - the count the worker reports.
  const unscanned = data.tickers.filter((ticker) => ticker.isActive && ticker.scanEnabled === false).length;
  const enabled = data.tickers.length - paused - unscanned;
  const rules = [
    ['Strong setup threshold', data.thresholds.alert],
    ['Watchlist threshold', data.thresholds.watchlist],
    ['Signal change threshold', data.thresholds.signalChange],
    ['Default timeframe', scanTimeframe(data)],
    ['RSI period', 14],
    ['MACD', '12 / 26 / 9'],
    ['SMA stack', '20 / 50 / 200'],
    ['Volume minimum', '0.8x'],
  ];

  return (
    <section className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_360px]">
      {data.unavailable ? <ScanUnavailable /> : <ScanList
        solo={solo}
        rows={data.tickers}
        scored={scored}
        enabled={enabled}
        paused={paused}
        unscanned={unscanned}
      />}

      {/* Row 438: on a phone the way to Appearance comes first, so "Settings" does not open on a ticker list. */}
      <aside className="space-y-3 max-lg:order-first">
        {navigation}

        <div className="terminal-panel rounded-panel p-4">
          <div className="flex items-center gap-2">
            <KeyRound size={16} className="text-accent" />
            <h2 className="text-body font-semibold text-ink">Where your data lives</h2>
          </div>
          <p className="mt-3 text-xs leading-5 text-ink-3">
            {solo
              ? "This build has no database. Your holdings and watchlist are saved in this browser only. Lyra looks up prices and splits by ticker symbol. If you add the Daily brief to Home, it sends our server a short summary of your book when it opens. When you ask the AI a question, your book goes with it if you use your own key; with Lyra's free model it goes only after you tick Include my book, which is off until you do. A trade you type into the chat is sent to our server to be read."
              : "RSI, MACD, scores, action states, portfolio risk, watchlist triggers, and alerts are worked out by Lyra's scanner, not on this screen."}
          </p>
          <p className="mt-2 text-xs leading-5 text-ink-3">
            Your name, AI key and notifications are in{' '}
            <Link href="/account" className="inline-flex items-center font-medium text-accent underline-offset-2 hover:underline max-md:min-h-11">
              Account settings
            </Link>
            .
          </p>
        </div>

        <div className="terminal-panel overflow-hidden">
          <div className="border-b border-line px-3 py-2">
            <h2 className="text-body font-semibold text-ink">Strategy rules</h2>
          </div>
          <div className="divide-y divide-line">
            {rules.map(([label, value]) => (
              <div className="flex items-center justify-between gap-3 px-3 py-2 text-xs" key={label}>
                <span className="text-ink-3">{label}</span>
                <span className="font-mono text-ink">{value}</span>
              </div>
            ))}
          </div>
        </div>
      </aside>
    </section>
  );
}

/** The list could not be read: say so, with no figure, search, chips or sort. "0 names" is only for a read that returned none. */
function ScanUnavailable() {
  return (
    <section className="terminal-panel rounded-panel p-4" aria-label="Scan list" data-scan-unavailable>
      <h2 className="text-body font-semibold text-ink">The scan list could not be read</h2>
      <p className="mt-2 text-xs leading-5 text-ink-3">Try again in a moment. Your holdings and watchlist are not affected.</p>
    </section>
  );
}

/**
 * The scan list as the account-scan-list render draws it: the count first, then a search, a filter, and
 * rows. Nothing the old sortable table did is gone: every name is a row, the sort is one menu, and the
 * state of each name (scored daily or not, scanned, paused, not scanned) is on its row.
 */
function ScanList({ solo, rows, scored, enabled, paused, unscanned }: {
  solo: boolean;
  rows: TickerSetting[];
  scored: Set<string>;
  enabled: number;
  paused: number;
  unscanned: number;
}) {
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'in' | 'all'>('in');
  const [sortId, setSortId] = useState('default');
  const [openAll, setOpenAll] = useState(false);

  const isIn = (ticker: TickerSetting) => (solo ? scored.has(ticker.symbol) : ticker.isActive && ticker.scanEnabled !== false);
  const inRows = rows.filter(isIn);
  const outside = rows.length - inRows.length;
  const status = (ticker: TickerSetting) => (solo ? (scored.has(ticker.symbol) ? 'Daily' : 'Not scored') : !ticker.isActive ? 'Paused' : ticker.scanEnabled === false ? 'Not scanned' : 'Scanned');

  // The sector is worth a place on a row, and in the sort menu, only once the list spans more than one.
  const manySectors = new Set(rows.map((ticker) => known(ticker.sector)).filter(Boolean)).size > 1;
  const sort = SORTS.find((item) => item.value === sortId && (manySectors || item.sort?.key !== 'sector'))?.sort ?? null;
  const needle = query.trim().toLowerCase();
  const shown = useMemo(() => {
    // A search reaches every name, so none is hidden behind the chip.
    const pool = view === 'in' && outside > 0 && !needle ? inRows : rows;
    const matched = needle ? pool.filter((ticker) => `${ticker.symbol} ${ticker.companyName}`.toLowerCase().includes(needle)) : pool;
    return sortedTableRows(matched, sort, (ticker, key) => known(ticker[key]));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, view, needle, sortId, outside]);
  const visible = needle || openAll ? shown : shown.slice(0, FIRST);

  const inWord = solo ? 'Scored' : 'Scanned';
  const mute = solo
    ? `Without a database this build scores the names it has daily prices for.${outside > 0 ? ` The other ${outside} are in the list, but are not scored here.` : ''}`
    : null;

  return (
    <div className="space-y-3">
      <section className="terminal-panel rounded-panel p-4" aria-label="Scan list">
        <h2 className="sr-only">{solo ? `${inRows.length} names scored daily` : 'What Lyra scans'}</h2>
        <HeadlineFigure
          label={solo ? 'Scored every day' : 'What Lyra scans'}
          value={String(solo ? inRows.length : enabled)}
          unit={(solo ? inRows.length : enabled) === 1 ? 'name' : 'names'}
        />
        {solo ? (
          <p className="mt-2 text-xs leading-5 text-ink-3">{mute}</p>
        ) : (
          <p className="mt-2 text-xs leading-5 text-ink-3" data-scan-summary>
            Lyra scans {enabled} {enabled === 1 ? 'name' : 'names'}
            {paused > 0 ? `, and ${paused} ${paused === 1 ? 'is' : 'are'} paused.` : '.'}
            {unscanned > 0 && ` ${unscanned} other ${unscanned === 1 ? 'name is' : 'names are'} on file but not scanned.`}
          </p>
        )}
      </section>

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

      {outside > 0 && (
        <Chips
          label="Which names"
          value={view}
          onChange={(next) => { setView(next); setOpenAll(false); }}
          options={[{ value: 'in', label: inWord }, { value: 'all', label: `All ${rows.length}` }]}
        />
      )}

      <label className="flex items-center gap-2 text-xs text-ink-3">
        <span>Sort by</span>
        <select
          value={sortId}
          onChange={(event) => setSortId(event.target.value)}
          className="min-h-11 rounded border border-line-strong bg-panel px-2 text-sub text-ink lg:min-h-8"
        >
          {SORTS.filter((item) => manySectors || !item.value.startsWith('sector:')).map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select>
      </label>

      {shown.length === 0 ? (
        <p className="px-1 py-4 text-center text-sub text-ink-3">{needle ? `No names match "${query.trim()}".` : 'No names to show right now.'}</p>
      ) : (
        <section aria-label="Names" className="terminal-panel rounded-panel px-4">
          <ul>
            {visible.map((ticker) => {
              // A sector, industry or exchange the data does not have is left out, never the word Unknown.
              const facts = [manySectors ? known(ticker.sector) : null, known(ticker.industry), known(ticker.exchange)].filter(Boolean);
              const state = status(ticker);
              return (
                <li key={ticker.symbol} className="flex min-h-[52px] items-center gap-3 border-b border-line py-2 last:border-b-0" data-name={ticker.symbol}>
                  <TickerLogo symbol={ticker.symbol} companyName={ticker.companyName} size={32} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-body font-semibold text-ink">{ticker.symbol}</span>
                    <span className="block truncate text-xs text-ink-3">{ticker.companyName}</span>
                    {facts.length > 0 && <span className="block truncate text-xs text-ink-3">{facts.join(' · ')}</span>}
                  </span>
                  <span className={`shrink-0 text-sub ${isIn(ticker) ? 'text-positive' : 'text-ink-3'}`} data-status>{state}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {!needle && !openAll && shown.length > FIRST && <Action quiet wide onClick={() => setOpenAll(true)}>{`Show all ${shown.length}`}</Action>}
    </div>
  );
}
