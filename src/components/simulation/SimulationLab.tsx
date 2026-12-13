'use client';

import { useEffect, useId, useState, useMemo } from 'react';
import type { PortfolioHolding, SignalRow } from '@/types/scanner';
import {
  calculateScenarioOutcomes,
  calculateCompoundingProjection,
  calculateWinRate,
  fullSimulationAnalysis,
  type TradeInputs,
} from '@/lib/simulation';
import { formatCurrency, formatNumber, formatPercent, formatSignedPercent, toneClass } from '@/lib/format';
import { TableHeading, sortedTableRows, useTableSort } from '@/components/tables/heading';
import { buildLocalPortfolioHoldings } from '@/lib/local-dashboard';
import { useSoloQuotes } from '@/lib/use-solo-quotes';
import {
  loadLocalHoldings,
  PORTFOLIO_CHANGED_EVENT,
} from '@/lib/local-portfolio';
import {
  loadOnboardingSummary,
  ONBOARDING_SUMMARY_CHANGED_EVENT,
} from '@/lib/onboarding-summary';

interface SimulationLabProps {
  portfolio: PortfolioHolding[];
  signals: SignalRow[];
  soloMode?: boolean;
}

/** Where Lyra's own resolved signals sit; an assumption above it is flagged on the page (row 433, V4-063). */
export const MEASURED_WIN_RATE_PCT = 50;
type ScenarioSortKey = 'move' | 'result' | 'money' | 'percent';
const SCENARIO_HEADING = 'px-3 py-2 [&_button]:!min-h-[44px] [&_button]:!text-[12px]';

function ScenarioNumber({ value, onAccept, labelId, min, max, whole = false }: {
  labelId: string;
  value: number;
  onAccept: (value: number) => void;
  min?: number;
  max?: number;
  whole?: boolean;
}) {
  const hintId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? String(value);
  const number = Number(text);
  const range = max !== undefined ? `from ${min} to ${max}` : min !== undefined ? `of ${min} or more` : '';
  const hint = `Enter a ${whole ? 'whole number' : 'number (decimals allowed)'}${range ? ` ${range}` : ''}.`;
  const valid = /^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(text)
    && Number.isFinite(number)
    && (!whole || (/^-?\d+$/.test(text) && Number.isSafeInteger(number)))
    && (min === undefined || number >= min)
    && (max === undefined || number <= max);
  const invalid = draft !== null && !valid;

  return (
    <>
      <input
        type="text"
        inputMode={whole ? 'numeric' : 'decimal'}
        value={text}
        aria-labelledby={labelId}
        aria-describedby={hintId}
        aria-invalid={invalid}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          if (draft !== null && valid) {
            onAccept(number);
            setDraft(null);
          }
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
          if (event.key === 'Escape') setDraft(null);
        }}
        className="h-9 rounded-cell border border-line-strong bg-panel px-2 font-mono text-sm text-ink-title outline-none focus:border-blue-focus/50 focus:ring-1 focus:ring-blue-focus/30"
      />
      <span id={hintId} className={invalid ? 'text-xs text-negative' : 'text-xs text-ink-3'}>
        {hint}{draft !== null && ` Results still use ${value}.`}
      </span>
    </>
  );
}

export function SimulationLab({ portfolio, signals, soloMode = false }: SimulationLabProps) {
  const [activePortfolio, setActivePortfolio] = useState(portfolio);
  const [activeCurrency, setActiveCurrency] = useState('USD');
  // Input state
  const [availableCash, setAvailableCash] = useState(5000);
  const [ticker, setTicker] = useState('AMD');
  const [tradeAmount, setTradeAmount] = useState(2000);
  const [entryPrice, setEntryPrice] = useState(() => signals.find((signal) => signal.symbol === 'AMD')?.close ?? 0);
  const [stopPercent, setStopPercent] = useState(6);
  const [targetPercent, setTargetPercent] = useState(14);
  const [holdingPeriodDays, setHoldingPeriodDays] = useState(21);

  // Compounding / projection inputs
  const [monthlyTargetPercent, setMonthlyTargetPercent] = useState(2.5);
  const [numberOfTrades, setNumberOfTrades] = useState(12);
  const [winRateAssumption, setWinRateAssumption] = useState(55);

  // Scenario customization
  const [bullMovePercent, setBullMovePercent] = useState(20);
  const [bearMovePercent, setBearMovePercent] = useState(-15);
  const { sort: scenarioSort, toggle: toggleScenarioSort } = useTableSort<ScenarioSortKey>();

  const quotes = useSoloQuotes(signals, soloMode);

  // Separate from the scenario seeding below, so a late quote never resets what is being typed.
  useEffect(() => {
    if (!soloMode) return;
    const refresh = () => setActivePortfolio(buildLocalPortfolioHoldings(loadLocalHoldings(), signals, quotes, { awaitSplits: soloMode }));
    refresh();
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(PORTFOLIO_CHANGED_EVENT, refresh);
  }, [signals, soloMode, quotes]);

  useEffect(() => {
    if (!soloMode) return;
    const refreshCash = () => {
      const capital = loadOnboardingSummary()?.capital;
      const savedCash = capital?.cashAvailable;
      if (typeof savedCash === 'number' && savedCash >= 0) {
        setAvailableCash(savedCash);
      }
      if (capital?.baseCurrency) {
        setActiveCurrency(capital.baseCurrency.toUpperCase());
      }
    };
    refreshCash();
    const first = loadLocalHoldings()[0];
    const accountCurrency =
      loadOnboardingSummary()?.capital?.baseCurrency?.toUpperCase() ?? 'USD';
    const firstSignal = first
      ? signals.find((signal) => signal.symbol === first.symbol)
      : undefined;
    if (first) {
      setTicker(first.symbol);
      const quoteCurrency = first.symbol.endsWith('.AX') ? 'AUD' : 'USD';
      setEntryPrice(
        quoteCurrency === accountCurrency
          ? firstSignal?.close || first.averageBuyPrice
          : 0,
      );
    } else {
      // Do not seed an AUD account with an unexplained USD AMD example. Solo has no
      // authoritative FX feed here, so a blank scenario is more honest than mixed currencies.
      setTicker('');
      setEntryPrice(0);
    }
    window.addEventListener(
      ONBOARDING_SUMMARY_CHANGED_EVENT,
      refreshCash,
    );
    return () => {
      window.removeEventListener(
        ONBOARDING_SUMMARY_CHANGED_EVENT,
        refreshCash,
      );
    };
  }, [signals, soloMode]);
  const cur = (value: number) =>
    Number.isFinite(value) ? formatCurrency(value, activeCurrency) : '-';
  const scenarioReady =
    ticker.trim().length > 0 && entryPrice > 0 && tradeAmount > 0;

  // Full analysis (recomputed on every input change)
  const analysis = useMemo(() => {
    const inputs: TradeInputs = {
      availableCash,
      ticker,
      tradeAmount,
      entryPrice,
      stopPercent,
      targetPercent,
      holdingPeriodDays,
    };

    // Exposure is a share of cash in one currency, so only holdings in that currency count.
    return fullSimulationAnalysis(inputs, activePortfolio?.filter((h) => (h.currency ?? 'USD') === activeCurrency) ?? null);
  }, [availableCash, ticker, tradeAmount, entryPrice, stopPercent, targetPercent, holdingPeriodDays, activePortfolio, activeCurrency]);

  // Scenarios with custom bull/bear moves
  const scenarios = useMemo(() => {
    return calculateScenarioOutcomes(
      analysis.inputs,
      analysis.sizing,
      bullMovePercent,
      bearMovePercent
    );
  }, [analysis, bullMovePercent, bearMovePercent]);
  const tableScenarios = sortedTableRows(scenarios, scenarioSort, (scenario, key) => {
    switch (key) {
      case 'move': return scenario.priceMove;
      case 'result': return scenario.resultPrice;
      case 'money': return scenario.pnlDollar;
      case 'percent': return scenario.pnlPercent;
    }
  });

  // Compounding projection
  const compoundingData = useMemo(() => {
    return calculateCompoundingProjection(availableCash, monthlyTargetPercent, numberOfTrades);
  }, [availableCash, monthlyTargetPercent, numberOfTrades]);

  // Win rate analysis. The inputs are the BULL/BEAR SCENARIO P&Ls (not the trade plan's
  // target/stop exits) - the tiles are labelled as scenario figures so the label matches
  // the number (2026-08-14 audit).
  const winRateAnalysis = useMemo(() => {
    const avgWin = scenarios[0]?.pnlDollar ?? 0; // Bull scenario profit
    const avgLoss = Math.abs(scenarios[2]?.pnlDollar ?? 0); // Bear scenario loss (absolute)
    return calculateWinRate(avgWin, avgLoss);
  }, [scenarios]);
  // EV at the USER'S win-rate assumption. calculateWinRate's expectedValuePerTrade is
  // evaluated AT the breakeven rate - identically $0 by construction - so rendering it
  // as "EV per trade" showed a permanent $0.00 as if measured (2026-08-14 audit).
  const assumptionEv =
    (winRateAnalysis.avgWinDollar * winRateAssumption) / 100 -
    winRateAnalysis.avgLossDollar * (1 - winRateAssumption / 100);

  return (
    <div className="space-y-3 pb-20 md:pb-0">
      {soloMode && (
        <p className="rounded-cell border border-blue-info/30 bg-blue-tint/50 px-3 py-2 text-xs text-blue-info">
          Solo treats every amount below as {activeCurrency} and does not convert
          currencies. Enter a same-currency price, or an FX-adjusted price you
          calculated yourself.
        </p>
      )}
      {/* Header */}
      <section className="grid grid-cols-2 gap-1.5 md:grid-cols-4">
        {[
          ['Available capital', cur(availableCash), 'text-ink'],
          ['Trade amount', cur(tradeAmount), 'text-accent'],
          ['Entry price', cur(entryPrice), 'text-ink-title'],
          ['Portfolio size', activePortfolio.length.toString(), 'text-blue-focus'],
        ].map(([label, value, tone]) => (
          <div className="terminal-panel rounded-cell p-2" key={label}>
            <p className="text-[9px] uppercase tracking-[0.12em] text-ink-3 max-md:text-xs md:truncate">{label}</p>
            <p className={`numeric mt-0.5 font-mono text-sm font-semibold md:truncate md:text-base ${tone}`}>{value}</p>
          </div>
        ))}
      </section>

      {/* Two-column layout: inputs left, outputs right */}
      <section className="grid gap-3 xl:grid-cols-[360px_1fr]">
        {/* INPUTS PANEL */}
        <aside className="space-y-3">
          {/* Trade Setup */}
          <div className="terminal-panel rounded-panel p-3">
            <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-ink-title">Trade setup</h2>
            <p className="mt-1 text-xs leading-snug text-ink-3">The numbers below start as an example, not a plan for you. Change them to your own.</p>
            <div className="mt-3 grid gap-2">
              <label className="grid gap-1">
                <span id="simulation-available-cash" className="text-[10px] uppercase tracking-[0.14em] text-ink-3">Available cash</span>
                <ScenarioNumber labelId="simulation-available-cash" value={availableCash} onAccept={setAvailableCash} min={0} />
              </label>
              <label className="grid gap-1">
                <span className="text-[10px] uppercase tracking-[0.14em] text-ink-3">Ticker</span>
                <input
                  type="text"
                  value={ticker}
                  onChange={(e) => setTicker(e.target.value.toUpperCase())}
                  className="h-9 rounded-cell border border-line-strong bg-panel px-2 font-mono text-sm text-ink-title outline-none focus:border-blue-focus/50 focus:ring-1 focus:ring-blue-focus/30"
                />
              </label>
              <label className="grid gap-1">
                <span id="simulation-trade-amount" className="text-[10px] uppercase tracking-[0.14em] text-ink-3">Trade amount ({activeCurrency})</span>
                <ScenarioNumber labelId="simulation-trade-amount" value={tradeAmount} onAccept={setTradeAmount} min={0} />
              </label>
              <label className="grid gap-1">
                <span id="simulation-entry-price" className="text-[10px] uppercase tracking-[0.14em] text-ink-3">Entry price ({activeCurrency})</span>
                <ScenarioNumber labelId="simulation-entry-price" value={entryPrice} onAccept={setEntryPrice} min={0} />
              </label>
              <label className="grid gap-1">
                <span id="simulation-stop-loss" className="text-[10px] uppercase tracking-[0.14em] text-ink-3">Stop loss (%)</span>
                <ScenarioNumber labelId="simulation-stop-loss" value={stopPercent} onAccept={setStopPercent} min={0} />
              </label>
              <label className="grid gap-1">
                <span id="simulation-target-profit" className="text-[10px] uppercase tracking-[0.14em] text-ink-3">Target profit (%)</span>
                <ScenarioNumber labelId="simulation-target-profit" value={targetPercent} onAccept={setTargetPercent} min={0} />
              </label>
              <label className="grid gap-1">
                <span id="simulation-holding-period" className="text-[10px] uppercase tracking-[0.14em] text-ink-3">Holding period (days)</span>
                <ScenarioNumber labelId="simulation-holding-period" value={holdingPeriodDays} onAccept={setHoldingPeriodDays} whole min={1} />
              </label>
            </div>
          </div>

          {/* Scenario Moves */}
          <div className="terminal-panel rounded-panel p-3">
            <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-ink-title">Scenario moves</h2>
            <div className="mt-3 grid gap-2">
              <label className="grid gap-1">
                <span id="simulation-bull-move" className="text-[10px] uppercase tracking-[0.14em] text-ink-3">Bull move (%)</span>
                <ScenarioNumber labelId="simulation-bull-move" value={bullMovePercent} onAccept={setBullMovePercent} />
              </label>
              <label className="grid gap-1">
                <span id="simulation-bear-move" className="text-[10px] uppercase tracking-[0.14em] text-ink-3">Bear move (%)</span>
                <ScenarioNumber labelId="simulation-bear-move" value={bearMovePercent} onAccept={setBearMovePercent} />
              </label>
            </div>
          </div>

          {/* Compounding Setup */}
          <div className="terminal-panel rounded-panel p-3">
            <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-ink-title">Projection</h2>
            <div className="mt-3 grid gap-2">
              <label className="grid gap-1">
                <span id="simulation-monthly-target" className="text-[10px] uppercase tracking-[0.14em] text-ink-3">Monthly target (%)</span>
                <ScenarioNumber labelId="simulation-monthly-target" value={monthlyTargetPercent} onAccept={setMonthlyTargetPercent} min={0} />
              </label>
              <label className="grid gap-1">
                <span id="simulation-number-of-months" className="text-[10px] uppercase tracking-[0.14em] text-ink-3">Number of months</span>
                <ScenarioNumber labelId="simulation-number-of-months" value={numberOfTrades} onAccept={setNumberOfTrades} whole min={1} />
              </label>
              <label className="grid gap-1">
                <span id="simulation-assumed-win-rate" className="text-[10px] uppercase tracking-[0.14em] text-ink-3">Assumed win rate (%)</span>
                <ScenarioNumber labelId="simulation-assumed-win-rate" value={winRateAssumption} onAccept={setWinRateAssumption} min={0} max={100} />
              </label>
            </div>
            {winRateAssumption > MEASURED_WIN_RATE_PCT && (
              <p role="note" className="mt-2 text-xs leading-snug text-accent">
                {winRateAssumption}% is your assumption. Lyra&apos;s signals have resolved near {MEASURED_WIN_RATE_PCT}% (see Track record), so a higher figure makes the projection look better than anything measured.
              </p>
            )}
          </div>
        </aside>

        {/* OUTPUTS PANELS */}
        <div className="space-y-3">
          {!scenarioReady ? (
            <div className="terminal-panel rounded-panel p-6 text-center">
              <p className="text-sm font-semibold text-ink-title">
                Enter a ticker and a positive {activeCurrency} entry price
              </p>
              <p className="mt-1 text-xs text-ink-3">
                Position sizing, risk, and scenario outcomes appear only after
                the inputs are complete.
              </p>
            </div>
          ) : (
            <>
          {/* Position Sizing */}
          <div className="terminal-panel rounded-panel p-3">
            <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-ink-title">Position sizing</h2>
            <div className="mt-3 grid grid-cols-2 gap-1.5 min-[400px]:grid-cols-3">
              {[
                ['Shares', formatNumber(analysis.sizing.shares, 2), 'text-ink-title'],
                ['Stop price', cur(analysis.sizing.stopPrice), 'text-negative'],
                ['Target price', cur(analysis.sizing.targetPrice), 'text-positive'],
              ].map(([label, value, tone]) => (
                <div key={label}>
                  <p className="text-[9px] uppercase tracking-[0.12em] text-ink-3 max-md:text-xs md:truncate">{label}</p>
                  <p className={`numeric mt-0.5 font-mono text-sm font-semibold md:truncate md:text-base ${tone}`}>{value}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Risk & Reward */}
          <div className="terminal-panel rounded-panel p-3">
            <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-ink-title">Risk & reward</h2>
            <div className="mt-3 grid grid-cols-2 gap-1.5 md:grid-cols-4">
              {[
                [`Risk (${activeCurrency})`, cur(analysis.riskReward.riskDollar), toneClass(-1)],
                [`Reward (${activeCurrency})`, cur(analysis.riskReward.rewardDollar), toneClass(1)],
                ['R:R ratio', formatNumber(analysis.riskReward.riskRewardRatio, 2), 'text-ink-title'],
                ['Risk % capital', formatPercent(analysis.riskReward.riskPercent), toneClass(-1)],
              ].map(([label, value, tone]) => (
                <div key={label}>
                  <p className="text-[9px] uppercase tracking-[0.12em] text-ink-3 max-md:text-xs md:truncate">{label}</p>
                  <p className={`numeric mt-0.5 font-mono text-sm font-semibold md:truncate md:text-base ${tone}`}>{value}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Position Weight & Exposure */}
          <div className="terminal-panel rounded-panel p-3">
            <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-ink-title">Exposure impact</h2>
            <div className="mt-3 grid grid-cols-2 gap-1.5 md:grid-cols-2">
              {[
                ['Position weight (share of your cash)', formatPercent(analysis.riskReward.positionWeightPercent, 1), 'text-ink-title'],
                ['Total portfolio exposure', formatPercent(analysis.exposure.totalExposureAfterTrade, 1), 'text-blue-focus'],
              ].map(([label, value, tone]) => (
                <div key={label}>
                  <p className="text-[9px] uppercase tracking-[0.12em] text-ink-3 max-md:text-xs md:truncate">{label}</p>
                  <p className={`numeric mt-0.5 font-mono text-sm font-semibold md:truncate md:text-base ${tone}`}>{value}</p>
                </div>
              ))}
            </div>
            {tradeAmount > availableCash && (
              <p role="alert" className="mt-2 text-xs text-negative">
                This trade is larger than your cash, so it needs money you have not entered. The weight is over 100% of your cash.
              </p>
            )}
          </div>

          {/* Scenario Table */}
          <div className="terminal-panel overflow-hidden rounded-panel">
            <div className="border-b border-line px-3 py-3">
              <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-ink-title">Bull / Base / Bear outcomes</h2>
              <p className="mt-1 font-mono text-xs text-ink-3">Deterministic scenario P&L at each price level.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-[12px]">
                <caption className="sr-only">Bull, base and bear outcomes from the entered trade assumptions</caption>
                <thead className="bg-chrome font-mono uppercase text-ink-3">
                  <tr>
                    <TableHeading label="Scenario" help="Bull, base and bear assumptions in their original order until a figure is sorted." className={SCENARIO_HEADING} />
                    <TableHeading label="Price move" help="Assumed percentage change from the entry price." className={SCENARIO_HEADING} sortKey="move" sort={scenarioSort} onSort={toggleScenarioSort} />
                    <TableHeading label="Result price" help="Entry price after the assumed move, in the selected currency." className={SCENARIO_HEADING} sortKey="result" sort={scenarioSort} onSort={toggleScenarioSort} />
                    <TableHeading label={`P&L (${activeCurrency})`} help="Estimated profit or loss on this trade in the selected currency." className={SCENARIO_HEADING} sortKey="money" sort={scenarioSort} onSort={toggleScenarioSort} />
                    <TableHeading label="P&L (%)" help="Estimated profit or loss as a percentage of the entry price." className={SCENARIO_HEADING} sortKey="percent" sort={scenarioSort} onSort={toggleScenarioSort} />
                    <TableHeading label="Status" help="Whether this scenario reaches the target, stop, or neither." className={SCENARIO_HEADING} />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {tableScenarios.map((s) => (
                    <tr className="font-mono text-ink-title" key={s.label}>
                      <td className="px-3 py-2">{s.label}</td>
                      <td className="px-3 py-2">{formatSignedPercent(s.priceMove, 1)}</td>
                      <td className="px-3 py-2">{cur(s.resultPrice)}</td>
                      <td className={`px-3 py-2 ${toneClass(s.pnlDollar)}`}>{cur(s.pnlDollar)}</td>
                      <td className={`px-3 py-2 ${toneClass(s.pnlPercent)}`}>{formatSignedPercent(s.pnlPercent, 1)}</td>
                      <td className="px-3 py-2">
                        <span
                          className={[
                            'rounded px-2 py-1 text-xs font-semibold',
                            s.status === 'won'
                              ? 'border-positive/40 bg-positive-tint text-positive'
                              : s.status === 'lost'
                                ? 'border-negative/40 bg-negative/10 text-negative'
                                : 'border-line-strong bg-panel text-ink-3',
                          ].join(' ')}
                        >
                          {s.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Win Rate & Expected Value */}
          <div className="terminal-panel rounded-panel p-3">
            <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-ink-title">Win rate analysis</h2>
            <div className="mt-3 grid grid-cols-2 gap-1.5 md:grid-cols-4">
              {[
                [`Bull scenario P&L (${activeCurrency})`, cur(winRateAnalysis.avgWinDollar), toneClass(1)],
                [`Bear scenario P&L (${activeCurrency})`, cur(winRateAnalysis.avgLossDollar), toneClass(-1)],
                ['Breakeven win %', formatPercent(winRateAnalysis.requiredWinRatePercent, 1), 'text-ink-title'],
                [`EV per trade (${activeCurrency})`, cur(assumptionEv), toneClass(assumptionEv)],
              ].map(([label, value, tone]) => (
                <div key={label}>
                  <p className="text-[9px] uppercase tracking-[0.12em] text-ink-3 max-md:text-xs md:truncate">{label}</p>
                  <p className={`numeric mt-0.5 font-mono text-sm font-semibold md:truncate md:text-base ${tone}`}>{value}</p>
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs leading-5 text-ink-2">
              Win/loss figures are your bull and bear scenario P&Ls, not the plan&apos;s target/stop exits. At your{' '}
              {formatPercent(winRateAssumption, 0)} win-rate assumption, expected value per trade is{' '}
              <span className={toneClass(assumptionEv)}>{cur(assumptionEv)}</span>.
            </p>
          </div>
            </>
          )}

          {/* Compounding Projection Chart */}
          <CompoundingProjectionChart
            data={compoundingData}
            initialCapital={availableCash}
            currency={activeCurrency}
          />
        </div>
      </section>
    </div>
  );
}

// =============================================================================
// COMPOUNDING PROJECTION MINI CHART
// =============================================================================

function CompoundingProjectionChart({
  data,
  initialCapital,
  currency,
}: {
  data: Array<{ month: number; endBalance: number }>;
  initialCapital: number;
  currency: string;
}) {
  const balances = data.map((d) => d.endBalance);
  const minBalance = Math.min(...balances, initialCapital);
  const maxBalance = Math.max(...balances, initialCapital);
  const range = maxBalance - minBalance || 1;

  const width = 600;
  const height = 160;
  const pad = 12;

  // Generate SVG path
  const step = data.length > 1 ? (width - pad * 2) / (data.length - 1) : 0;
  const path = data
    .map((d, i) => {
      const x = pad + step * i;
      const y = height - pad - ((d.endBalance - minBalance) / range) * (height - pad * 2);
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`;
    })
    .join(' ');

  const finalBalance = data[data.length - 1]?.endBalance ?? initialCapital;
  const totalGain = finalBalance - initialCapital;
  const totalGainPercent = (totalGain / initialCapital) * 100;

  return (
    <div className="terminal-panel overflow-hidden rounded-panel">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-3">Compounding projection</p>
          <p className="mt-1 text-xs text-ink-2">Growth to {formatCurrency(finalBalance, currency)} over {data.length - 1} months.</p>
        </div>
        <div className="text-right">
          <p className={`numeric font-mono text-sm font-semibold ${toneClass(totalGain)}`}>{formatCurrency(totalGain, currency)}</p>
          <p className={`numeric font-mono text-xs ${toneClass(totalGain)}`}>{formatSignedPercent(totalGainPercent, 1)}</p>
        </div>
      </div>
      <div className="relative h-40 overflow-hidden px-4 py-4">
        {/* SVG paints use Tailwind stroke-/fill- token classes (presentation attributes cannot
            resolve CSS var(); the class form keeps the chart on the token palette). */}
        <svg className="h-full w-full" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
          {/* Grid line */}
          <line x1="0" x2={width} y1={height / 2} y2={height / 2} className="stroke-line" strokeWidth="1" />
          {/* Path - projection line reads as info/selection blue, not a gain/loss claim */}
          <path d={path} fill="none" className="stroke-blue-focus" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          {/* End dot */}
          {data.length > 0 && (
            <circle cx={pad + step * (data.length - 1)} cy={height - pad - ((finalBalance - minBalance) / range) * (height - pad * 2)} r="3" className="fill-blue-focus" />
          )}
        </svg>
        <div className="absolute bottom-2 left-4 right-4 flex justify-between font-mono text-[10px] text-ink-dim">
          <span>Month 0</span>
          <span>Month {data.length - 1}</span>
        </div>
      </div>
    </div>
  );
}
