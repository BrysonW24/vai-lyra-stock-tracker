import type { ReactNode } from 'react';
import Link from 'next/link';
import { KeyRound, Palette, SlidersHorizontal } from 'lucide-react';
import { pageTitleClass } from '@/lib/ui';
import type { DashboardData, TickerSetting } from '@/types/scanner';
import { TickerLogo } from '@/components/TickerLogo';
import { ThemeToggle } from '@/components/ThemeToggle';
import { scanTimeframe } from '@/lib/format';
import { scoredOfListed } from '@/lib/scan-coverage';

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
  // An account with a scan opens on the names that are scored too; with no scored name yet it lists them all (row 438).
  const folded = solo || scoredRows.length > 0;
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
          <h1 className={pageTitleClass}>{solo ? `${scoredRows.length} names scored daily in this build` : folded ? `${scoredRows.length} names scored` : 'Ticker universe'}</h1>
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
        ) : folded ? (
          <>
            <p className="border-b border-line px-3 py-2 text-xs leading-5 text-ink-3">
              {scoredOfListed(scoredRows.length, data.tickers.length)}
              {unscoredRows.length > 0 && ' The rest are on the list but have no score in the latest scan.'}
            </p>
            <TickerTable rows={scoredRows} solo={false} scored={scored} />
            {unscoredRows.length > 0 && (
              <details className="border-t border-line">
                <summary className="flex min-h-11 cursor-pointer items-center px-3 text-xs font-medium text-ink-2 hover:text-ink">
                  Show the {unscoredRows.length} names with no score in the latest scan
                </summary>
                <TickerTable rows={unscoredRows} solo={false} scored={scored} />
              </details>
            )}
          </>
        ) : (
          <TickerTable rows={data.tickers} solo={false} scored={scored} />
        )}
      </div>

      <aside className="space-y-3">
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
        </div>

        <div className="terminal-panel p-3">
          <div className="flex items-center gap-2">
            <KeyRound size={16} className="text-accent" />
            <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-ink-title">Where your data lives</h2>
          </div>
          <p className="mt-3 text-xs leading-5 text-ink-3">
            {solo
              ? "This build has no database. Your holdings and watchlist are saved in this browser only. Lyra looks up prices and splits by ticker symbol. In Full view the daily brief sends our server a short summary of your book when it opens. When you ask the AI a question, your book goes with it if you use your own key; with Lyra's free model it goes only after you tick Include my book, which is off until you do. A trade you type into the chat is sent to our server to be read."
              : 'RSI, MACD, scores, action states, portfolio risk, watchlist triggers, and alerts are produced by the worker and stored in Supabase.'}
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
  return (
    <div className="overflow-x-auto">
      {/* Under 768px each row is a card: same cells, no second copy. */}
      <table className="min-w-full text-left text-xs max-md:block">
        <thead className="bg-chrome font-mono uppercase text-ink-3 max-md:hidden">
          <tr>
            <th className="px-3 py-2">Ticker</th>
            <th className="px-3 py-2">Company</th>
            <th className="px-3 py-2">Sector</th>
            <th className="px-3 py-2">Industry</th>
            <th className="px-3 py-2">Exchange</th>
            <th className="px-3 py-2">{solo ? 'Scored' : 'Scan'}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line max-md:block">
          {rows.map((ticker) => (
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
                <td className={`px-3 py-2 max-md:order-2 max-md:ml-auto max-md:p-0 ${ticker.isActive ? 'text-positive' : 'text-ink-3'}`}>{ticker.isActive ? 'enabled' : 'paused'}</td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
