'use client';

import { useEffect, useState } from 'react';
import { sharedCloseDay } from '@/lib/price-as-of';
import { useSearchParams } from 'next/navigation';
import { AsOfMark } from '@/components/tickers/AsOfMark';
import Link from 'next/link';
import { ArrowUpRight, ChevronRight } from 'lucide-react';
import type { SignalRow } from '@/types/scanner';
import { NumberField } from '@/components/onboarding/StrategyPicker';
import {
  PRESET_STRATEGIES,
  getStrategyById,
  getStrategyList,
  matchStrategy,
  describeRule,
} from '@/lib/strategy';
import { formatNumber, toneClass } from '@/lib/format';
import { StatusBadge } from '@/components/StatusBadge';
import { OpeningRow, PageHeader, Sheet } from '@/components/ScreenKitForms';
import { Action, GroupLabel, ICON, ScoreChip, SourceLine } from '@/components/ScreenKit';
import { TickerLogo } from '@/components/TickerLogo';
import { DataMark } from '@/components/phone/DataLabel';
import { FIXED_KEY_HEAD, FIXED_KEY_CELL } from '@/components/tables/fit';
import { TableHeading, sortedTableRows, useTableSort } from '@/components/tables/heading';
import { changeText, isKnown, scoreText } from '@/lib/score-words';

interface StrategyLabProps {
  signals: SignalRow[];
}

interface ThresholdOverride {
  rsiMin?: number;
  rsiMax?: number;
}

type MatchSortKey = 'ticker' | 'score' | 'rsi' | 'hist' | 'volume';
const MATCH_HEADING = 'px-3 py-2 [&_button]:!min-h-[44px] [&_button]:!text-[12px]';
/** The one rule set whose RSI range can be adjusted, and that range as the rule set writes it. */
const ADJUSTABLE = 'momentum-recovery';

/** The history-state key marking an entry this page pushed when a rule set was opened. */
const OPENED_HERE = 'labStrategy';

/** True when the current history entry is one this page pushed (not a ?strategy link opened directly). */
function openedHere(): boolean {
  const state = window.history.state as Record<string, unknown> | null;
  return typeof state?.[OPENED_HERE] === 'string';
}

/** A rule set id from the address, if it names one. */
function known(id: string | null): string | null {
  return id && getStrategyById(id) ? id : null;
}

function rsiBoundsOf(id: string): [number, number] | null {
  const rule = getStrategyById(id)?.rules.find((r) => r.field === 'rsi');
  return rule && rule.operator === 'between' && Array.isArray(rule.value) && rule.value.length === 2
    ? [Number(rule.value[0]), Number(rule.value[1])]
    : null;
}

export function StrategyLab({ signals }: StrategyLabProps) {
  // The open rule set is in the address (?strategy=), so Back returns to the list on a phone. On a
  // wide screen the list and the open rule set sit side by side, the first one open by default.
  // Outside the app router (a test render) there are no search params: the list, first one open.
  const asked = useSearchParams()?.get('strategy') ?? null;
  const [chosen, setChosen] = useState<string | null>(known(asked));
  useEffect(() => setChosen(known(asked)), [asked]);
  useEffect(() => {
    // A page restored from the back/forward cache shows the rule set its address names.
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) setChosen(known(new URLSearchParams(window.location.search).get('strategy')));
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);
  const selectedStrategyId = chosen ?? PRESET_STRATEGIES[0].id;
  const [thresholds, setThresholds] = useState<ThresholdOverride>({});
  // The sheet edits a draft; Show matches applies it, Reset returns to the rule set's own range.
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draft, setDraft] = useState<ThresholdOverride>({});
  const { sort: matchSort, toggle: toggleMatchSort } = useTableSort<MatchSortKey>();

  const selectedStrategy = getStrategyById(selectedStrategyId);
  if (!selectedStrategy) {
    return <div className="text-ink-3">Strategy not found</div>;
  }

  const withRange = (range: ThresholdOverride) => {
    const bounds = rsiBoundsOf(selectedStrategyId);
    if (selectedStrategyId !== ADJUSTABLE || !bounds || (range.rsiMin === undefined && range.rsiMax === undefined)) return selectedStrategy;
    return {
      ...selectedStrategy,
      rules: selectedStrategy.rules.map((r) => (r.field === 'rsi' ? { ...r, value: [range.rsiMin ?? bounds[0], range.rsiMax ?? bounds[1]] } : r)),
    };
  };
  const activeStrategy = withRange(thresholds);
  const bounds = rsiBoundsOf(selectedStrategyId) ?? [30, 50];
  const draftLow = draft.rsiMin ?? thresholds.rsiMin ?? bounds[0];
  const draftHigh = draft.rsiMax ?? thresholds.rsiMax ?? bounds[1];
  const draftCount = matchStrategy(withRange({ rsiMin: draftLow, rsiMax: draftHigh }), signals).length;

  const matches = matchStrategy(activeStrategy, signals);
  const strategies = getStrategyList().map((strategy) => {
    const preset = getStrategyById(strategy.id);
    const count = strategy.id === selectedStrategyId ? matches.length : preset ? matchStrategy(preset, signals).length : null;
    return { ...strategy, count };
  });
  const tableMatches = sortedTableRows(matches, matchSort, (signal, key) => {
    switch (key) {
      case 'ticker': return signal.symbol;
      case 'score': return signal.score;
      case 'rsi': return signal.rsi;
      case 'hist': return signal.histDelta;
      case 'volume': return signal.volumeRatio;
    }
  });

  const choose = (id: string) => {
    setChosen(id);
    setThresholds({});
    setDraft({});
    const state = window.history.state as Record<string, unknown> | null;
    window.history.pushState({ ...(state ?? {}), [OPENED_HERE]: id }, '', `?strategy=${encodeURIComponent(id)}`);
  };
  // Back from a rule set this page opened goes back one entry, so the phone's own Back does not
  // return to it. A ?strategy link opened directly has nothing of ours behind it: that entry becomes
  // the list instead, so the reader is not taken off the page.
  const backToList = () => {
    if (openedHere()) {
      window.history.back();
      return;
    }
    const { [OPENED_HERE]: _none, ...rest } = (window.history.state as Record<string, unknown> | null) ?? {};
    window.history.replaceState(rest, '', window.location.pathname);
    setChosen(null);
  };
  const closeDay = signals.length ? sharedCloseDay(signals.map((signal) => ({ symbol: signal.symbol, stamp: signal.lastUpdated, priceDay: signal.priceDay, priceFinal: signal.priceFinal }))) : null;

  return (
    <div className="space-y-3 pb-20 md:pb-0">
      <div className={chosen ? 'max-lg:hidden' : ''}>
        <PageHeader title="Test a rule" />
      </div>

      {/* Under 1024px this is one column and one step at a time: the list, then the rule set a reader
          opens. It is minmax(0,1fr), not the default auto, so the 1,100px matches table scrolls inside
          its own box and cannot make the whole page slide sideways. */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[300px_minmax(0,1fr)]">
        <aside className={`min-w-0 ${chosen ? 'max-lg:hidden' : ''}`}>
          <ul className="terminal-panel rounded-panel px-4" aria-label="Rule sets">
            {strategies.map((strat) => {
              const open = strat.id === selectedStrategyId;
              return (
                <li key={strat.id} className="border-b border-line last:border-b-0">
                  <button
                    type="button"
                    aria-current={open ? 'true' : undefined}
                    onClick={() => choose(strat.id)}
                    className={`flex min-h-[52px] w-full items-center gap-3 py-2 text-left ${open ? 'lg:text-blue-info' : ''}`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-3">
                        <span className={`min-w-0 break-words text-sm font-semibold ${open ? 'text-ink lg:text-blue-info' : 'text-ink'}`}>{strat.name}</span>
                        <span className="shrink-0 font-mono text-sm tabular-nums text-ink-2">
                          {strat.count === null || !signals.length ? 'No scan' : `${strat.count} now`}
                        </span>
                      </span>
                      <span className="mt-0.5 block text-xs text-ink-3">{strat.description}</span>
                    </span>
                    <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3 lg:hidden" />
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>

        <div className={`min-w-0 space-y-3 ${chosen ? '' : 'max-lg:hidden'}`}>
          <div className="lg:hidden">
            <PageHeader title={selectedStrategy.name} onBack={backToList} />
          </div>
          <section className="terminal-panel rounded-panel p-3" aria-label={`${selectedStrategy.name} rules`}>
            <h2 className="text-body font-semibold text-ink max-lg:hidden">{selectedStrategy.name}</h2>
            <p className="text-sub text-ink-2 lg:mt-1">{selectedStrategy.description}</p>
            <div className="mt-3">
              <GroupLabel>Rules</GroupLabel>
              <ul className="mt-1">
                {activeStrategy.rules.map((rule, idx) => (
                  <li key={idx} className="flex min-h-11 items-center border-b border-line font-mono text-sub text-ink-2 last:border-b-0">
                    {describeRule(rule)}
                  </li>
                ))}
              </ul>
            </div>
            {selectedStrategyId === ADJUSTABLE && (
              <div className="mt-2">
                <Action quiet onClick={() => { setDraft({}); setSheetOpen(true); }}>Adjust RSI range</Action>
              </div>
            )}
          </section>

          {/* Matches now: one row a name on a phone; the sortable table on a wide screen. */}
          <section className="terminal-panel overflow-hidden rounded-panel">
            <h2 className="border-b border-line px-3 py-3 text-body font-semibold text-ink">{signals.length ? `Matches now (${matches.length})` : 'Matches now'}</h2>

            <div className="hidden overflow-x-auto md:block">
              {/* Six columns fit the box at 768 and 1280. The Action column only repeated Status in lower
                  case and pushed the table to 1,100px, so Action needed a sideways scroll (2026-12-17). */}
              <table className="w-full text-left text-[12px]">
                <caption className="sr-only">Current names matching the selected strategy and their latest scan figures</caption>
                <thead className="bg-chrome font-mono uppercase text-ink-3">
                  <tr>
                    <TableHeading label="Ticker" help="Scanned name. Opens its name page." className={`${MATCH_HEADING} ${FIXED_KEY_HEAD}`} sortKey="ticker" sort={matchSort} onSort={toggleMatchSort} />
                    <TableHeading label="Score" help="Latest setup score, followed by its change; sorts by the score itself." className={MATCH_HEADING} sortKey="score" sort={matchSort} onSort={toggleMatchSort} />
                    <TableHeading label="RSI" help="Relative strength index from the latest scan, 0 to 100." className={MATCH_HEADING} sortKey="rsi" sort={matchSort} onSort={toggleMatchSort} />
                    <TableHeading label="Hist Δ" help="Change in the MACD histogram since the prior scan." className={MATCH_HEADING} sortKey="hist" sort={matchSort} onSort={toggleMatchSort} />
                    <TableHeading label="Vol" help="Trading volume compared with its recent average, shown as a multiple." className={MATCH_HEADING} sortKey="volume" sort={matchSort} onSort={toggleMatchSort} />
                    <TableHeading label="Status" help="Current scan setup state for this name." className={MATCH_HEADING} />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {matches.length > 0 ? (
                    tableMatches.map((signal) => (
                      <tr className="font-mono text-ink-title hover:bg-line/30" key={signal.symbol}>
                        <td className={`px-3 py-2 font-semibold text-ink ${FIXED_KEY_CELL}`}>
                          <Link href={`/tickers/${signal.symbol}`} className="inline-flex items-center gap-1 [@media(pointer:coarse)]:min-h-11">
                            {signal.symbol} <ArrowUpRight size={11} />
                          </Link>
                          {/* A sample row says so, as on Radar: the Solo banner promises samples are labelled. */}
                          {signal.sample ? <span className="ml-2"><DataMark kind="sample" /></span> : null}
                        </td>
                        <td className="px-3 py-2">{scoreText(signal.score)} <span className={toneClass(signal.scoreDelta)}>{isKnown(signal.score) ? changeText(signal.scoreDelta, signal.score) : ''}</span> <AsOfMark open={signal.priceFinal === false} scoredThrough={signal.scoredThrough} className="block font-sans" /></td>
                        <td className="px-3 py-2">{formatNumber(signal.rsi)}</td>
                        <td className="px-3 py-2">{formatNumber(signal.histDelta, 2)}</td>
                        <td className="px-3 py-2">{formatNumber(signal.volumeRatio, 2)}x</td>
                        <td className="px-3 py-2">
                          <StatusBadge status={signal.status} />
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr className="font-mono text-ink-3">
                      <td colSpan={6} className="px-3 py-4 text-center text-sm">
                        {signals.length ? 'No names match now.' : 'No scan yet, so nothing was checked.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <ul className="px-4 md:hidden">
              {matches.length > 0 ? (
                matches.map((signal) => (
                  <li key={signal.symbol} className="border-b border-line last:border-b-0">
                    <Link href={`/tickers/${signal.symbol}`} className="flex min-h-[60px] items-center gap-3 py-2">
                      <TickerLogo symbol={signal.symbol} companyName={signal.companyName} size={36} drawn />
                      <span className="min-w-0 flex-1">
                        <span className="block text-body font-semibold text-ink">{signal.symbol}</span>
                        {signal.companyName ? <span className="block break-words text-xs text-ink-3">{signal.companyName}</span> : null}
                        <span className="mt-0.5 block font-mono text-xs tabular-nums text-ink-2">
                          RSI {formatNumber(signal.rsi, 0)} · volume {formatNumber(signal.volumeRatio, 1)}x usual
                        </span>
                        <AsOfMark open={signal.priceFinal === false} scoredThrough={signal.scoredThrough} />
                        {signal.sample ? <span className="mt-1 block"><DataMark kind="sample" /></span> : null}
                      </span>
                      <ScoreChip score={signal.score} word />
                    </Link>
                  </li>
                ))
              ) : (
                <li className="py-3 text-sub text-ink-2">
                  {signals.length ? (
                    <>
                      <p>No names match now.</p>
                      <p className="text-xs text-ink-3">Lyra checks again at the next scan.</p>
                    </>
                  ) : (
                    <>
                      <p>No scan yet, so nothing was checked.</p>
                      <p className="text-xs text-ink-3">Matches show here after the first scan.</p>
                    </>
                  )}
                </li>
              )}
            </ul>
          </section>

          {/* No backtest engine yet: one row says so, and no figure is ever drawn in place of one. */}
          <ul className="terminal-panel rounded-panel px-4">
            <OpeningRow name="How it has done" preview="Not measured yet">
              <p>Lyra has not recorded the outcomes of this rule set yet.</p>
              <p>Its win rate, average move and worst drop show here once they are measured.</p>
              <p>Lyra never shows a made-up win rate.</p>
            </OpeningRow>
          </ul>
        </div>
      </div>

      <SourceLine words={signals.length ? `${strategies.length} rule sets. Matches from the ${closeDay ? `last scan, ${closeDay}` : 'latest scan'}.` : `${strategies.length} rule sets. No scan yet.`} />

      <Sheet open={sheetOpen} title="RSI range" onClose={() => setSheetOpen(false)}>
        <p className="text-sub text-ink-2">{selectedStrategy.name}</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <div className="grid gap-1">
            <span aria-hidden className="text-sub font-medium text-ink-2">RSI low</span>
            <NumberField
              label="RSI low"
              value={draftLow}
              min={0}
              max={100}
              refuse={(v) => (v >= draftHigh ? 'The low must be under the high.' : null)}
              onCommit={(v) => setDraft((prev) => ({ ...prev, rsiMin: v }))}
              className="min-h-11 w-full rounded-control border border-line-strong bg-panel px-3 font-mono text-body text-ink focus:border-blue-focus focus:outline-none"
            />
          </div>
          <div className="grid gap-1">
            <span aria-hidden className="text-sub font-medium text-ink-2">RSI high</span>
            <NumberField
              label="RSI high"
              value={draftHigh}
              min={0}
              max={100}
              refuse={(v) => (v <= draftLow ? 'The high must be over the low.' : null)}
              onCommit={(v) => setDraft((prev) => ({ ...prev, rsiMax: v }))}
              className="min-h-11 w-full rounded-control border border-line-strong bg-panel px-3 font-mono text-body text-ink focus:border-blue-focus focus:outline-none"
            />
          </div>
        </div>
        <p role="status" className="mt-3 text-sub text-ink-2">
          {draftCount} {draftCount === 1 ? 'name matches' : 'names match'} at {draftLow} to {draftHigh}.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Action onClick={() => { setThresholds({ rsiMin: draftLow, rsiMax: draftHigh }); setSheetOpen(false); }}>Show matches</Action>
          <Action quiet onClick={() => { setDraft({}); setThresholds({}); setSheetOpen(false); }}>Reset</Action>
        </div>
      </Sheet>
    </div>
  );
}
