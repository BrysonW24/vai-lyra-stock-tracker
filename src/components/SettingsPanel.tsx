'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Check, HardDrive, Search, X } from 'lucide-react';
import type { DashboardData, TickerSetting } from '@/types/scanner';
import { TickerLogo } from '@/components/TickerLogo';
import { known, useScanSort } from '@/components/settings/ScanSort';
import { Action, HeadlineFigure, ICON, ListCard, Notice, PlainRow, SourceLine, Tag } from '@/components/ScreenKit';
import { SplitBar } from '@/components/ScreenKitCharts';
import { Chips, Sheet } from '@/components/ScreenKitForms';

interface SettingsPanelProps {
  data: DashboardData;
  /** The rows to the other settings pages. "Where your data lives" joins them, since it opens here. */
  navigation?: ReactNode;
}

/** The first few names; "Show all" opens the rest. A search shows every match. */
const FIRST = 5;

/** The scan list with no account, as account-scan-list-v3.html draws it. With an account it is ScanSettings. */
export function SettingsPanel({ data, navigation }: SettingsPanelProps) {
  const [dataOpen, setDataOpen] = useState(false);
  // No database: there is no worker or scan list, only the names scored from daily prices.
  const scored = new Set(data.signals.filter((signal) => !signal.sample).map((signal) => signal.symbol));
  return (
    <section className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_360px]">
      <ScanList rows={data.tickers} scored={scored} />

      {/* account-scan-list-v3.html: the count and the names first, then the rows to the other settings. */}
      <aside className="space-y-3">
        <ListCard label="More settings">
          {navigation}
          <PlainRow name="Where your data lives" icon={HardDrive} onClick={() => setDataOpen(true)} chevron />
        </ListCard>
        <Sheet open={dataOpen} title="Where your data lives" onClose={() => setDataOpen(false)}>
          <p className="text-sub text-ink-2">
            {"This build has no database. Your holdings and watchlist are saved in this browser only. Lyra looks up prices and splits by ticker symbol. If you add the Daily brief to Home, it sends our server a short summary of your book when it opens. When you ask the AI a question, your book goes with it if you use your own key; with Lyra's free model it goes only after you tick Include my portfolio, which is off until you do. A trade you type into the chat is sent to our server to be read."}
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
      <div className="lg:col-span-2">
        <SourceLine words="Solo scores the names it has daily prices for." />
      </div>
    </section>
  );
}

/**
 * The scan list as account-scan-list-v3.html draws it: the count with a bar of what kind of names they are,
 * then a search, a filter, and rows. Nothing the old sortable table did is gone: every name is a row and the
 * sort is one menu. A name scored every day carries a tick; only one scored on its own page carries a word,
 * so the exceptions stand out.
 */
function ScanList({ rows, scored }: { rows: TickerSetting[]; scored: Set<string> }) {
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'in' | 'all'>('in');
  const [openAll, setOpenAll] = useState(false);
  const { manySectors, sorted, button, sheet } = useScanSort(rows);

  const isIn = (ticker: TickerSetting) => scored.has(ticker.symbol);
  const inRows = rows.filter(isIn);
  const outside = rows.length - inRows.length;
  const status = (ticker: TickerSetting) => (isIn(ticker) ? 'Daily' : 'On its page');

  const needle = query.trim().toLowerCase();
  // A search reaches every name, so none is hidden behind the chip.
  const pool = view === 'in' && outside > 0 && !needle ? inRows : rows;
  const shown = sorted(needle ? pool.filter((ticker) => `${ticker.symbol} ${ticker.companyName}`.toLowerCase().includes(needle)) : pool);
  const visible = needle || openAll ? shown : shown.slice(0, FIRST);

  // Solo scores the names it has daily prices for, so scoring none means they did not arrive.
  const notLoaded = inRows.length === 0;

  return (
    <div className="space-y-3">
      {notLoaded ? null : <section className="terminal-panel rounded-panel p-4" aria-label="Scan list">
        {/* The figure below says the count; a screen reader hears it once, here and not twice. */}
        <h2 className="sr-only">Scan list</h2>
        <HeadlineFigure
          label="Scored every day"
          value={String(inRows.length)}
          unit={inRows.length === 1 ? 'name' : 'names'}
        />
        {outside > 0 ? (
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
          options={[{ value: 'in', label: 'Every day' }, { value: 'all', label: `All ${rows.length}` }]}
        />
      )}

        {button}
      </div>
      {sheet}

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
