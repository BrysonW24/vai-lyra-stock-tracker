'use client';

import { useEffect, useMemo, useState } from 'react';
import { Action, CompareTable, HeadlineFigure, ListCard, Notice, SourceLine } from '@/components/ScreenKit';
import { TextField } from '@/components/ScreenKitForms';
import { TickerLogo } from '@/components/TickerLogo';
import { AsOfMark } from '@/components/tickers/AsOfMark';
import { DataMark } from '@/components/phone/DataLabel';
import { TAP } from '@/lib/tap';
import type { DashboardData, SignalRow } from '@/types/scanner';
import { loadLocalHoldings } from '@/lib/local-portfolio';
import { formatNumber, formatSignedNumber, formatSignedPercent } from '@/lib/format';

/**
 * Compare names, as explore-comparison.html draws it: the chosen names as rows under the field, the
 * higher score, then one table with the names across and the figures down. A tap on a figure's name
 * sorts the names by it, so the old metric buttons and ranked bars are rows of the table now.
 *
 * Every figure is the latest scan's, as the engine computed it. Lyra keeps no history per name yet, so
 * nothing here is drawn over time (the 2026-08-11 honesty audit removed an invented history).
 */

type Tone = 'up' | 'down' | 'flat';
const signedTone = (value: number): Tone => (value > 0 ? 'up' : value < 0 ? 'down' : 'flat');

type Measure = { name: string; read: (s: SignalRow) => number; text: (s: SignalRow) => string; tone?: (s: SignalRow) => Tone };

const MEASURES: Measure[] = [
  { name: 'Score', read: (s) => s.score, text: (s) => `${Math.round(s.score)}` },
  { name: 'Change in score', read: (s) => s.scoreDelta, text: (s) => formatSignedNumber(s.scoreDelta, 0), tone: (s) => signedTone(s.scoreDelta) },
  { name: 'Today', read: (s) => s.priceChange1d, text: (s) => formatSignedPercent(s.priceChange1d), tone: (s) => signedTone(s.priceChange1d) },
  { name: 'Momentum (RSI)', read: (s) => s.rsi, text: (s) => formatNumber(s.rsi, 1) },
  { name: 'Trend (MACD)', read: (s) => s.macdHistogram, text: (s) => formatSignedNumber(s.macdHistogram, 2), tone: (s) => signedTone(s.macdHistogram) },
  { name: 'Volume vs usual', read: (s) => s.volumeRatio, text: (s) => `${formatNumber(s.volumeRatio, 2)}x` },
  { name: 'Above 60-day low', read: (s) => s.distanceFromLow, text: (s) => `${formatNumber(s.distanceFromLow, 1)}%` },
];

type Sort = { measure: string; direction: 'ascending' | 'descending' };

export function ComparisonLab({ data }: { data: DashboardData }) {
  const scanned = data.signals;
  const bySymbol = useMemo(() => new Map(scanned.map((s) => [s.symbol, s])), [scanned]);
  const industry = useMemo(() => new Map(data.tickers.map((t) => [t.symbol, t.industry])), [data.tickers]);

  // An account must never pick up a different reader's device-only book.
  const portfolioNames = () => {
    const holdings = data.unavailable ? [] : data.mode === 'supabase' ? data.portfolio : loadLocalHoldings();
    return [...new Set(holdings.map((holding) => holding.symbol.toUpperCase()).filter((symbol) => bySymbol.has(symbol)))].slice(0, 6);
  };
  const [portfolioMissing, setPortfolioMissing] = useState(false);
  const defaults = useMemo(() => scanned.slice(0, 3).map((s) => s.symbol), [scanned]);
  const [selected, setSelected] = useState<string[]>(defaults);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<Sort>({ measure: 'Score', direction: 'descending' });

  // Start from the reader's own names when Lyra scans any of them.
  useEffect(() => {
    const owned = portfolioNames();
    if (owned.length > 0) setSelected(owned);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const chosen = selected.map((t) => bySymbol.get(t)).filter((s): s is SignalRow => Boolean(s));
  const measure = MEASURES.find((m) => m.name === sort.measure) ?? MEASURES[0];
  const ordered = [...chosen].sort((a, b) => (sort.direction === 'descending' ? measure.read(b) - measure.read(a) : measure.read(a) - measure.read(b)));

  const add = (symbol: string) => {
    setSelected((prev) => (prev.includes(symbol) ? prev : [...prev, symbol].slice(-6)));
    setSearch('');
  };
  const remove = (symbol: string) => setSelected((prev) => prev.filter((t) => t !== symbol));
  const usePortfolio = () => {
    const owned = portfolioNames();
    setPortfolioMissing(!owned.length);
    if (owned.length > 0) setSelected(owned);
  };
  // First tap on a figure sorts high to low; a second tap on the same one turns it round.
  const sortBy = (name: string) =>
    setSort((prev) => ({ measure: name, direction: prev.measure === name && prev.direction === 'descending' ? 'ascending' : 'descending' }));

  const query = search.trim().toLowerCase();
  const matches = query
    ? scanned.filter((s) => !selected.includes(s.symbol) && (s.symbol.toLowerCase().includes(query) || s.companyName.toLowerCase().includes(query))).slice(0, 8)
    : [];
  const about = (s: SignalRow) => [s.companyName, industry.get(s.symbol)].filter(Boolean).join(' · ');
  const open = chosen.find((s) => s.priceFinal === false);

  return (
    <div className="space-y-[12px]">
      <TextField label="Add a name" value={search} onChange={setSearch} placeholder="Any name in the scan" input={{ autoCapitalize: 'characters', autoComplete: 'off', enterKeyHint: 'search' }} />

      {query ? (
        matches.length ? (
          <ListCard label="Names to add">
            {matches.map((s) => (
              <NameRow key={s.symbol} signal={s} about={about(s)} action="Add" onAction={() => add(s.symbol)} />
            ))}
          </ListCard>
        ) : (
          <p role="status" className="text-sub text-ink-2">
            Not in the latest scan.
          </p>
        )
      ) : null}

      {portfolioMissing ? <Notice headline="No holdings match the latest scan." lines={['Your choice is unchanged.']} /> : null}

      {chosen.length ? (
        <ListCard label="Chosen names">
          {chosen.map((s) => (
            <NameRow key={s.symbol} signal={s} about={about(s)} action="Remove" onAction={() => remove(s.symbol)} />
          ))}
        </ListCard>
      ) : null}

      {chosen.length < 2 ? (
        <Notice headline={chosen.length ? 'Pick one more name to compare.' : 'Pick two names to compare.'} lines={['Or start from your portfolio.']} />
      ) : (
        <>
          <section aria-label="Score" className="terminal-panel rounded-panel p-[16px]">
            <TopScore names={chosen} />
          </section>
          <section aria-label="Side by side" className="terminal-panel rounded-panel px-4">
            <CompareTable
              caption={`${ordered.map((s) => s.symbol).join(', ')} side by side, ordered by ${sort.measure.toLowerCase()}`}
              names={ordered.map((s) => s.symbol)}
              rows={MEASURES.map((m) => ({ measure: m.name, values: ordered.map((s) => ({ text: m.text(s), tone: m.tone?.(s) })) }))}
              sorted={sort}
              onSort={sortBy}
            />
            {open ? <AsOfMark open scoredThrough={open.scoredThrough} className="block pb-[12px]" /> : null}
          </section>
        </>
      )}

      <Action quiet={chosen.length > 0} wide onClick={usePortfolio}>
        Use my portfolio
      </Action>
      <SourceLine words={chosen.length ? 'From the latest scan only. No history is kept per name yet' : 'From the latest scan only'} />
    </div>
  );
}

/** The higher score among the chosen names, as the render's .fig; a tie names every name that holds it. */
function TopScore({ names }: { names: SignalRow[] }) {
  const best = Math.max(...names.map((s) => s.score));
  const leaders = names.filter((s) => s.score === best);
  const label = leaders.length > 1 ? 'Same score' : names.length === 2 ? 'Higher score' : 'Highest score';
  const note = leaders.length > 1 ? leaders.map((s) => s.symbol).join(' and ') : `${leaders[0].symbol} · ${leaders[0].companyName}`;
  return <HeadlineFigure label={label} value={`${Math.round(best)}`} note={note} />;
}

/** A name in a list: logo, ticker, company and industry, and one word that acts (Add or Remove). */
function NameRow({ signal, about, action, onAction }: { signal: SignalRow; about: string; action: 'Add' | 'Remove'; onAction: () => void }) {
  return (
    <li className="flex min-h-[52px] items-center gap-[12px] border-b border-line py-[8px] last:border-b-0">
      <TickerLogo symbol={signal.symbol} companyName={signal.companyName} size={36} drawn />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-[8px] text-body font-semibold text-ink">
          {signal.symbol}
          {signal.sample === true ? <DataMark kind="sample" /> : null}
        </span>
        {about ? <span className="block break-words text-xs text-ink-3">{about}</span> : null}
      </span>
      <button
        type="button"
        title={action}
        aria-label={`${action} ${signal.symbol}`}
        onClick={onAction}
        className={`inline-flex min-h-11 min-w-11 shrink-0 items-center justify-end text-sub font-medium hover:underline ${action === 'Remove' ? 'text-ink-3' : 'text-blue-info'} ${TAP}`}
      >
        {action}
      </button>
    </li>
  );
}
