'use client';

import { useEffect, useState } from 'react';
import { sharedCloseDay } from '@/lib/price-as-of';
import { useSearchParams } from 'next/navigation';
import { hourlyMark } from '@/components/HourlyBarsMark';
import { AsOfMark } from '@/components/tickers/AsOfMark';
import Link from 'next/link';
import { ArrowUpRight, SlidersHorizontal, Trophy } from 'lucide-react';
import type { SignalRow } from '@/types/scanner';
import { NumberField } from '@/components/onboarding/StrategyPicker';
import { PRESET_STRATEGIES, getStrategyById, matchStrategy, rsiRange, ruleRow, withRsiRange } from '@/lib/strategy';
import { formatNumber, toneClass } from '@/lib/format';
import { StatusBadge } from '@/components/StatusBadge';
import { BackRow, OpeningRow, PageHeader, Sheet } from '@/components/ScreenKitForms';
import { Action, EmptyState, IconTile, SourceLine, Tag, TickerRow } from '@/components/ScreenKit';
import { RsiHandles } from '@/components/strategy/RsiHandles';
import { DataMark } from '@/components/phone/DataLabel';
import { FIXED_KEY_HEAD, FIXED_KEY_CELL } from '@/components/tables/fit';
import { TableHeading, sortedTableRows, useTableSort } from '@/components/tables/heading';
import { changeText, isKnown, scoreText } from '@/lib/score-words';
import { ScoreLabel } from '@/components/track-record/ScoreLabel';

interface StrategyLabProps {
  signals: SignalRow[];
  /** What each company does, by ticker ("Software"), for the line under a match's ticker. */
  industries?: Record<string, string>;
}

type MatchSortKey = 'ticker' | 'score' | 'rsi' | 'hist' | 'volume';
const MATCH_HEADING = 'px-3 py-2 [&_button]:!min-h-[44px] [&_button]:!text-[12px]';
/** A card's own title, as ListCard draws it: 16px semibold, 12px above and 4px below. */
const CARD_TITLE = 'px-[16px] pb-[4px] pt-[12px] text-body font-[650] text-ink';
/** The rule set Lyra's own score looks for, which the drawing sets apart in green. */
const LYRAS_OWN = PRESET_STRATEGIES[0].id;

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

export function StrategyLab({ signals, industries = {} }: StrategyLabProps) {
  // The open rule set is in the address (?strategy=), so Back returns to the list on a phone. On a
  // wide screen the list and the open rule set sit side by side, the first one open by default.
  // Outside the app router (a test render) there are no search params: the list, first one open.
  const asked = useSearchParams()?.get('strategy') ?? null;
  const [chosen, setChosen] = useState<string | null>(known(asked));
  // The changed RSI range, for the open rule set only: leaving it, by any Back, drops the change.
  const [range, setRange] = useState<[number, number] | null>(null);
  // The sheet edits a draft (null while it is shut); Show matches applies it, Reset returns to the rule
  // set's own range.
  const [draft, setDraft] = useState<[number, number] | null>(null);
  /** Shows one rule set, or the list, with nothing carried over from the last one. */
  const show = (id: string | null) => {
    setChosen(id);
    setRange(null);
    setDraft(null);
  };
  useEffect(() => show(known(asked)), [asked]);
  useEffect(() => {
    // A page restored from the back/forward cache shows the rule set its address names.
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) show(known(new URLSearchParams(window.location.search).get('strategy')));
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);
  const selectedStrategyId = chosen ?? PRESET_STRATEGIES[0].id;
  const { sort: matchSort, toggle: toggleMatchSort } = useTableSort<MatchSortKey>();

  const selectedStrategy = getStrategyById(selectedStrategyId);
  if (!selectedStrategy) {
    return <div className="text-ink-3">Strategy not found</div>;
  }

  const own = rsiRange(selectedStrategy);
  const activeStrategy = range ? withRsiRange(selectedStrategy, range) : selectedStrategy;
  const [draftLow, draftHigh] = draft ?? range ?? own ?? [0, 100];
  const draftCount = matchStrategy(withRsiRange(selectedStrategy, [draftLow, draftHigh]), signals).length;

  const matches = matchStrategy(activeStrategy, signals);
  const strategies = PRESET_STRATEGIES.map((strategy) => ({
    ...strategy,
    count: strategy.id === selectedStrategyId ? matches.length : matchStrategy(strategy, signals).length,
  }));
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
    show(id);
    // Only this page's own mark: Next adds its own state and then follows the address. Given a copy of
    // Next's state it takes the entry for one of its own, never sees the address change, and Back left
    // the rule set on screen (found 21 Dec).
    window.history.pushState({ [OPENED_HERE]: id }, '', `?strategy=${encodeURIComponent(id)}`);
  };
  // Back from a rule set this page opened goes back one entry, so the phone's own Back does not
  // return to it. A ?strategy link opened directly has nothing of ours behind it: that entry becomes
  // the list instead, so the reader is not taken off the page.
  const backToList = () => {
    if (openedHere()) {
      window.history.back();
      return;
    }
    window.history.replaceState({}, '', window.location.pathname);
    show(null);
  };
  const closeDay = signals.length ? sharedCloseDay(signals.map((signal) => ({ symbol: signal.symbol, stamp: signal.lastUpdated, priceDay: signal.priceDay, priceFinal: signal.priceFinal }))) : null;
  const scanWords = signals.length ? `Matches from the ${closeDay ? `last scan, ${closeDay}` : 'latest scan'}${signals.some((signal) => signal.sample) ? '' : ', on Yahoo Finance prices'}.` : 'No scan yet.';
  /** "Adobe · Software": the company, and what it does when that is on file. */
  const company = (signal: SignalRow) => [signal.companyName, industries[signal.symbol]].filter((part) => part && part !== 'Unknown').join(' · ') || undefined;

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
              const lyras = strat.id === LYRAS_OWN;
              return (
                <li key={strat.id} className="border-b border-line last:border-b-0">
                  <button type="button" aria-current={open ? 'true' : undefined} onClick={() => choose(strat.id)} className="flex min-h-[60px] w-full items-center gap-[12px] py-[12px] text-left">
                    <IconTile icon={SlidersHorizontal} group={lyras ? 'discover' : 'desk'} row />
                    <span className="min-w-0 flex-1">
                      <span className={`block break-words text-body font-semibold ${open ? 'text-ink lg:text-blue-info' : 'text-ink'}`}>{strat.name}</span>
                      <span className="block text-xs text-ink-3">{strat.short}</span>
                    </span>
                    <span className="shrink-0">
                      {signals.length ? <Tag kind={lyras ? 'good' : 'info'}>{`${strat.count} now`}</Tag> : <Tag kind="muted">No scan</Tag>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="mt-3">
            <SourceLine words={`Seven rule sets. ${scanWords}`} />
          </div>
        </aside>

        <div className={`min-w-0 space-y-3 ${chosen ? '' : 'max-lg:hidden'}`}>
          {/* One box for both, so the hidden one leaves no gap over the other. */}
          <div>
            <div className="space-y-3 lg:hidden">
              <BackRow label="Test a rule" onBack={backToList} />
              <PageHeader title={selectedStrategy.name} sub={selectedStrategy.about} />
            </div>
            <div className="max-lg:hidden">
              <h2 className="text-title font-bold leading-tight tracking-[-0.01em] text-ink">{selectedStrategy.name}</h2>
              <p className="text-sub text-ink-3">{selectedStrategy.about}</p>
            </div>
          </div>

          <section className="terminal-panel rounded-panel" aria-label={`${selectedStrategy.name} rules`}>
            <h2 className={CARD_TITLE}>Rules</h2>
            <ul className="px-[16px]">
              {activeStrategy.rules.map((rule) => {
                const { name, value } = ruleRow(rule);
                return (
                  <li key={rule.field} className="flex min-h-[48px] items-center justify-between gap-[12px] border-b border-line py-[6px] text-body text-ink last:border-b-0">
                    <span className="shrink-0 font-medium">{name}</span>{' '}
                    <b className="min-w-0 text-right font-semibold">{value}</b>
                  </li>
                );
              })}
            </ul>
            {own && (
              <div className="px-[16px] pb-[16px]">
                <Action quiet wide onClick={() => setDraft(range ?? own)}>Adjust RSI range</Action>
              </div>
            )}
          </section>

          {/* Matches now: one row a name on a phone; the sortable table on a wide screen. */}
          {matches.length === 0 ? (
            <section className="terminal-panel rounded-panel" aria-label="Matches now">
              {signals.length ? (
                <EmptyState line="No names match now." second="Lyra checks again at the next scan." />
              ) : (
                <EmptyState line="No scan yet, so nothing was checked." second="Matches show here after the first scan." />
              )}
            </section>
          ) : (
            <section className="terminal-panel overflow-hidden rounded-panel" aria-label="Matches now">
              <h2 className={CARD_TITLE}>Matches now</h2>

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
                    {tableMatches.map((signal) => (
                      <tr className="font-mono text-ink-title hover:bg-line/30" key={signal.symbol}>
                        <td className={`px-3 py-2 font-semibold text-ink ${FIXED_KEY_CELL}`}>
                          <Link href={`/tickers/${signal.symbol}`} className="inline-flex items-center gap-1 [@media(pointer:coarse)]:min-h-11">
                            {signal.symbol} <ArrowUpRight size={11} />
                          </Link>
                          {/* A sample row says so, as on Radar: the Solo banner promises samples are labelled. */}
                          {signal.sample ? <span className="ml-2"><DataMark kind="sample" /></span> : <span className="ml-2">{hourlyMark(signal)}</span>}
                        </td>
                        <td className="px-3 py-2">{scoreText(signal.score)} <span className={toneClass(signal.scoreDelta)}>{isKnown(signal.score) ? changeText(signal.scoreDelta, signal.score) : ''}</span> <AsOfMark open={signal.priceFinal === false} scoredThrough={signal.scoredThrough} className="block font-sans" /></td>
                        <td className="px-3 py-2">{formatNumber(signal.rsi)}</td>
                        <td className="px-3 py-2">{formatNumber(signal.histDelta, 2)}</td>
                        <td className="px-3 py-2">{formatNumber(signal.volumeRatio, 2)}x</td>
                        <td className="px-3 py-2">
                          <StatusBadge status={signal.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <ul className="px-4 md:hidden">
                {matches.map((signal) => (
                  <TickerRow
                    key={signal.symbol}
                    symbol={signal.symbol}
                    company={company(signal)}
                    href={`/tickers/${signal.symbol}`}
                    score={signal.score}
                    word="inside"
                    facts={[
                      { text: `RSI ${formatNumber(signal.rsi, 0)}`, tone: 'muted' },
                      { text: `volume ${formatNumber(signal.volumeRatio, 1)}x usual`, tone: 'muted' },
                    ]}
                    note={
                      <>
                        <AsOfMark open={signal.priceFinal === false} scoredThrough={signal.scoredThrough} />
                        {signal.sample ? <span className="mt-1 block"><DataMark kind="sample" /></span> : hourlyMark(signal)}
                      </>
                    }
                  />
                ))}
              </ul>
              <ScoreLabel className="px-4" />
            </section>
          )}

          {/* No backtest engine yet: one row says so, and no figure is ever drawn in place of one. */}
          <ul className="terminal-panel rounded-panel px-4">
            <OpeningRow name="How it has done" icon={Trophy} group="discover" chevron="right" preview="Not measured yet">
              <p>Lyra has not recorded the outcomes of this rule set yet.</p>
              <p>Its win rate, average move and worst drop show here once they are measured.</p>
              <p>Lyra never shows a made-up win rate.</p>
            </OpeningRow>
          </ul>
          {/* On a wide screen the list's own line, beside this, says it. */}
          <div className="lg:hidden">
            <SourceLine words={scanWords} />
          </div>
        </div>
      </div>

      <Sheet open={draft !== null} title="RSI range" onClose={() => setDraft(null)}>
        <p className="-mt-3 text-sub text-ink-3">{selectedStrategy.name}</p>
        <RsiHandles low={draftLow} high={draftHigh} onLow={(low) => setDraft([low, draftHigh])} onHigh={(high) => setDraft([draftLow, high])} />
        <div className="grid grid-cols-2 gap-[8px]">
          <div className="grid gap-1">
            <span aria-hidden className="text-sub font-semibold text-ink">RSI low</span>
            <NumberField
              label="RSI low"
              value={draftLow}
              min={0}
              max={100}
              refuse={(v) => (v >= draftHigh ? 'The low must be under the high.' : null)}
              onCommit={(v) => setDraft([v, draftHigh])}
              className="min-h-11 w-full rounded-control border border-line-strong bg-panel px-[12px] text-body font-semibold text-ink focus:border-blue-focus focus:outline-none"
            />
          </div>
          <div className="grid gap-1">
            <span aria-hidden className="text-sub font-semibold text-ink">RSI high</span>
            <NumberField
              label="RSI high"
              value={draftHigh}
              min={0}
              max={100}
              refuse={(v) => (v <= draftLow ? 'The high must be over the low.' : null)}
              onCommit={(v) => setDraft([draftLow, v])}
              className="min-h-11 w-full rounded-control border border-line-strong bg-panel px-[12px] text-body font-semibold text-ink focus:border-blue-focus focus:outline-none"
            />
          </div>
        </div>
        <p role="status" className="mt-[12px] text-sub text-ink-3">
          {draftCount} {draftCount === 1 ? 'name matches' : 'names match'} at {draftLow} to {draftHigh}.
        </p>
        <div className="mt-[12px] grid gap-[12px]">
          <Action wide onClick={() => { setRange([draftLow, draftHigh]); setDraft(null); }}>Show matches</Action>
          <Action quiet wide onClick={() => { setRange(null); setDraft(null); }}>Reset</Action>
        </div>
      </Sheet>
    </div>
  );
}
