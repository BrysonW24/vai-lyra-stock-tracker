'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { KeyRound, Palette, SlidersHorizontal } from 'lucide-react';
import { pageTitleClass } from '@/lib/ui';
import type { DashboardData, TickerSetting } from '@/types/scanner';
import { TickerLogo } from '@/components/TickerLogo';
import { FeedbackSettings } from '@/components/craft/Craft';
import { ThemeToggle } from '@/components/ThemeToggle';
import { scanTimeframe } from '@/lib/format';
import { sortedTableRows, TableHeading, useTableSort } from '@/components/tables/heading';

interface SettingsPanelProps {
  data: DashboardData;
  /** The view and navigation choices. The page supplies them, because they come from cookies. */
  navigation?: ReactNode;
}

export function SettingsPanel({ data, navigation }: SettingsPanelProps) {
  // No database: there is no worker or scan list, only the names scored from daily prices.
  const solo = data.mode !== 'supabase';
  const scored = new Set(data.signals.filter((signal) => !signal.sample).map((signal) => signal.symbol));
  // Solo opens on the names that are scored; the long tail of names that are not is behind a fold.
  const scoredRows = data.tickers.filter((ticker) => scored.has(ticker.symbol));
  const unscoredRows = data.tickers.filter((ticker) => !scored.has(ticker.symbol));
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
    <section className="grid gap-3 lg:grid-cols-[1fr_360px]">
      <div className="terminal-panel overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-3 py-2">
          <h2 className={pageTitleClass}>{solo ? `${scoredRows.length} names scored daily in this build` : 'What Lyra scans'}</h2>
          <SlidersHorizontal size={16} className="text-ink-3" />
        </div>
        {solo ? (
          <>
            <p className="border-b border-line px-3 py-2 text-xs leading-5 text-ink-3">
              Without a database this build scores the names it has daily prices for.
              {unscoredRows.length > 0 && ` The other ${unscoredRows.length} are in the list, but are not scored here.`}
            </p>
            <TickerTable rows={scoredRows} solo scored={scored} />
            {unscoredRows.length > 0 && (
              <details className="border-t border-line">
                <summary className="flex min-h-11 cursor-pointer items-center px-3 text-xs font-medium text-ink-2 hover:text-ink">
                  Show the {unscoredRows.length} names not scored in this build
                </summary>
                <TickerTable rows={unscoredRows} solo scored={scored} />
              </details>
            )}
          </>
        ) : (
          <>
            <p className="border-b border-line px-3 py-2 text-xs leading-5 text-ink-3" data-scan-summary>
              Lyra scans {enabled} {enabled === 1 ? 'name' : 'names'}
              {paused > 0 ? `, and ${paused} ${paused === 1 ? 'is' : 'are'} paused.` : '.'}
              {unscanned > 0 && ` ${unscanned} other ${unscanned === 1 ? 'name is' : 'names are'} on file but not scanned.`}
            </p>
            <details>
              <summary className="flex min-h-11 cursor-pointer items-center px-3 text-xs font-medium text-ink-2 hover:text-ink">
                Show all {data.tickers.length} names
              </summary>
              <TickerTable rows={data.tickers} solo={false} scored={scored} />
            </details>
          </>
        )}
      </div>

      {/* Row 438: on a phone the view settings come first, so "Settings" does not open on a ticker list. */}
      <aside className="space-y-3 max-lg:order-first">
        {navigation}

        <div className="terminal-panel p-3">
          <div className="flex items-center gap-2">
            <Palette size={16} className="text-accent" />
            <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-ink-title">Appearance</h2>
          </div>
          <p className="mt-2 text-xs leading-5 text-ink-3">
            Light is the default and dark is a choice. Your pick applies to the whole app and is remembered on this device.
          </p>
          <div className="mt-3">
            <ThemeToggle />
          </div>
          <div className="mt-3">
            <FeedbackSettings />
          </div>
        </div>

        <div className="terminal-panel p-3">
          <div className="flex items-center gap-2">
            <KeyRound size={16} className="text-accent" />
            <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-ink-title">Where your data lives</h2>
          </div>
          <p className="mt-3 text-xs leading-5 text-ink-3">
            {solo
              ? "This build has no database. Your holdings and watchlist are saved in this browser only. Lyra looks up prices and splits by ticker symbol. In Full view the daily brief sends our server a short summary of your book when it opens. When you ask the AI a question, your book goes with it if you use your own key; with Lyra's free model it goes only after you tick Include my book, which is off until you do. A trade you type into the chat is sent to our server to be read."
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
            <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-ink-title">Strategy rules</h2>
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

/**
 * A sector, industry or exchange cell. A value the data does not have ("Unknown", or nothing) is
 * a dash in the table and left out of the phone card, never the word Unknown (row 438, V4-075).
 */
function FactCell({ value, dot = false }: { value?: string | null; dot?: boolean }) {
  const known = value && value.trim() && value.trim().toLowerCase() !== 'unknown' ? value : null;
  const phone = known ? `max-md:order-4 max-md:p-0 max-md:text-ink-3${dot ? " max-md:before:content-['·_']" : ''}` : 'max-md:hidden';
  return (
    <td className={`px-3 py-2 ${phone}`} data-fact={known ? undefined : 'missing'}>
      {known ?? <span className="text-ink-3" aria-label="Not known">-</span>}
    </td>
  );
}

/** The ticker list. Under 768px each row is a card: same cells, no second copy. */
function TickerTable({ rows, solo, scored }: { rows: TickerSetting[]; solo: boolean; scored: Set<string> }) {
  type SortKey = 'symbol' | 'companyName' | 'sector' | 'industry' | 'exchange';
  const { sort, toggle } = useTableSort<SortKey>();
  const ordered = sortedTableRows(rows, sort, (ticker, key) => {
    const value = ticker[key];
    return value && value.trim().toLowerCase() !== 'unknown' ? value : null;
  });
  return (
    <div className="overflow-x-auto">
      {/* Under 768px each row is a card: same cells, no second copy. */}
      <table className="min-w-full text-left text-xs max-md:block">
        <thead className="bg-chrome font-mono uppercase text-ink-3 max-md:hidden">
          <tr>
            <TableHeading label="Ticker" help="Ticker symbol in this build's name list." className="px-3 py-2" sortKey="symbol" sort={sort} onSort={toggle} />
            <TableHeading label="Company" help="Company name supplied with the ticker." className="px-3 py-2" sortKey="companyName" sort={sort} onSort={toggle} />
            <TableHeading label="Sector" help="Known sector; missing sectors sort last." className="px-3 py-2" sortKey="sector" sort={sort} onSort={toggle} />
            <TableHeading label="Industry" help="Known industry; missing industries sort last." className="px-3 py-2" sortKey="industry" sort={sort} onSort={toggle} />
            <TableHeading label="Exchange" help="Known listing exchange; missing exchanges sort last." className="px-3 py-2" sortKey="exchange" sort={sort} onSort={toggle} />
            <TableHeading label={solo ? 'Scored' : 'Scan'} help={solo ? 'Daily means this build scores the name; not scored means it is listed only.' : 'Enabled names are scanned; paused names are not scanned.'} className="px-3 py-2" />
          </tr>
        </thead>
        <tbody className="divide-y divide-line max-md:block">
          {ordered.map((ticker) => (
            <tr className="font-mono text-ink-title hover:bg-panel max-md:flex max-md:flex-wrap max-md:items-center max-md:gap-x-2 max-md:px-3 max-md:py-2" key={ticker.symbol}>
              <td className="px-3 py-2 font-semibold text-ink max-md:p-0">
                <span className="inline-flex items-center gap-1.5">
                  <TickerLogo symbol={ticker.symbol} companyName={ticker.companyName} size={16} />
                  {ticker.symbol}
                </span>
              </td>
              <td className="px-3 py-2 max-md:order-3 max-md:basis-full max-md:p-0">{ticker.companyName}</td>
              <FactCell value={ticker.sector} />
              <FactCell value={ticker.industry} dot />
              <FactCell value={ticker.exchange} dot />
              {solo ? (
                <td className={`px-3 py-2 max-md:order-2 max-md:ml-auto max-md:p-0 ${scored.has(ticker.symbol) ? 'text-positive' : 'text-ink-3'}`}>{scored.has(ticker.symbol) ? 'daily' : 'not scored'}</td>
              ) : (
                <td className={`px-3 py-2 max-md:order-2 max-md:ml-auto max-md:p-0 ${ticker.isActive && ticker.scanEnabled !== false ? 'text-positive' : 'text-ink-3'}`}>{!ticker.isActive ? 'paused' : ticker.scanEnabled === false ? 'not scanned' : 'scanned'}</td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
