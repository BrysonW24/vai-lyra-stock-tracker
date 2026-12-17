'use client';

import { useEffect, useId, useState, useMemo, type ReactNode } from 'react';
import { tradeCurrency } from '@/lib/symbols';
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
import { Notice, SourceLine, Tag, TextAction } from '@/components/ScreenKit';
import { CurrencyNotSet } from '@/components/CurrencyNotSet';
import { OpeningRow } from '@/components/ScreenKitForms';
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
  /** The currency the signed-in reader saved; null when none is saved, left out when nobody is signed in. Never assumed to be US dollars. */
  baseCurrency?: string | null;
}

/** An amount in its currency, or a plain number when the reader has saved none. */
const money = (value: number, currency: string) => (currency ? formatCurrency(value, currency) : formatNumber(value));

/** Where Lyra's own resolved signals sit; an assumption above it is flagged on the page (row 433, V4-063). */
export const MEASURED_WIN_RATE_PCT = 50;
type ScenarioSortKey = 'move' | 'result' | 'money' | 'percent';
/** Said against THIS trade's stop and target, never the scenario's own wording: "at" only where the move is the trade's. */
export function scenarioWords(move: number, stopPct: number, targetPct: number): string {
  const same = (a: number, b: number) => Math.abs(a - b) < 1e-9;
  if (targetPct > 0 && move >= targetPct) return same(move, targetPct) ? 'at the target' : 'past the target';
  if (stopPct > 0 && move <= -stopPct) return same(move, -stopPct) ? 'at the stop' : 'past the stop';
  // Nothing to be between: no stop or target set says nothing rather than a vague "between them".
  if (stopPct > 0 && targetPct > 0) return 'between them';
  if (targetPct > 0) return 'short of the target';
  if (stopPct > 0) return 'above the stop';
  return '';
}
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
  // A stored close can carry float noise (432.2000005449219): the box shows it as a person would type it.
  const shown = String(Number(value.toFixed(4)));
  const text = draft ?? shown;
  const number = Number(text);
  const range = max !== undefined ? `from ${min} to ${max}` : min !== undefined ? `of ${min} or more` : '';
  const hint = `Enter a ${whole ? 'whole number' : 'number (decimals allowed)'}${range ? ` ${range}` : ''}.`;
  const isValid = (candidate: string) => {
    const n = Number(candidate);
    return /^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(candidate)
      && Number.isFinite(n)
      && (!whole || (/^-?\d+$/.test(candidate) && Number.isSafeInteger(n)))
      && (min === undefined || n >= min)
      && (max === undefined || n <= max);
  };
  const valid = isValid(text);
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
        onChange={(event) => {
          const next = event.target.value;
          setDraft(next);
          // A number that fits is used as it is typed, so the results never lag a box the reader is still in.
          if (isValid(next)) onAccept(Number(next));
        }}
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
        className="min-h-11 min-w-0 w-full rounded-control border border-line-strong bg-panel px-3 text-body tabular-nums text-ink-title outline-none focus:border-blue-focus/50 focus:ring-1 focus:ring-blue-focus/30"
      />
      {/* What a box takes is read out with it; on screen it shows only while typing, so a full form is not a
          column of the same sentence. */}
      <span id={hintId} className={invalid ? 'text-xs text-negative' : 'sr-only'}>
        {hint}{invalid && ` Results still use ${shown}.`}
      </span>
    </>
  );
}

export function SimulationLab({ portfolio, signals, soloMode = false, baseCurrency }: SimulationLabProps) {
  const [activePortfolio, setActivePortfolio] = useState(portfolio);
  // Empty means the reader has saved none: amounts are plain numbers and the page says so. Nobody signed in
  // (the example tour, built on US-listed names) shows its examples in US dollars.
  const [activeCurrency, setActiveCurrency] = useState(baseCurrency === undefined && !soloMode ? 'USD' : (baseCurrency?.toUpperCase() ?? ''));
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
  // More opens the seven boxes the two headline results do not depend on. "Example numbers" shows while
  // the starting values are untouched, as the mockup says it.
  const [more, setMore] = useState(false);
  const [touched, setTouched] = useState(false);
  const accept = (set: (value: number) => void) => (value: number) => {
    setTouched(true);
    set(value);
  };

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
      loadOnboardingSummary()?.capital?.baseCurrency?.toUpperCase() ?? '';
    const firstSignal = first
      ? signals.find((signal) => signal.symbol === first.symbol)
      : undefined;
    if (first) {
      setTicker(first.symbol);
      const quoteCurrency = tradeCurrency(first.symbol);
      setEntryPrice(
        // With no saved currency the price cannot be matched to one: left blank, not assumed to fit.
        accountCurrency !== '' && quoteCurrency === accountCurrency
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
  const unit = activeCurrency ? ` (${activeCurrency})` : '';
  const cur = (value: number) =>
    Number.isFinite(value) ? money(value, activeCurrency) : '-';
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
    return fullSimulationAnalysis(inputs, activePortfolio?.filter((h) => h.currency === activeCurrency) ?? null);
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

  // Win rate needed, for THIS trade: what its stop loses and its target makes (30% for $2,000 at a 6% stop and
  // 14% target: 120 / (120 + 280)). With no stop or no target there is no figure, not an assumed 50%.
  const winRateAnalysis = useMemo(() => {
    const { riskDollar, rewardDollar } = analysis.riskReward;
    if (!(stopPercent > 0) || !(targetPercent > 0) || !(riskDollar > 0) || !(rewardDollar > 0)) return null;
    return calculateWinRate(rewardDollar, riskDollar);
  }, [analysis, stopPercent, targetPercent]);
  // EV at the USER'S win-rate assumption (calculateWinRate's own EV is $0 by construction at breakeven).
  const assumptionEv = winRateAnalysis
    ? (winRateAnalysis.avgWinDollar * winRateAssumption) / 100 - winRateAnalysis.avgLossDollar * (1 - winRateAssumption / 100)
    : 0;

  const field = (id: string, label: string, input: ReactNode, wide = false) => (
    <label className={`grid min-w-0 gap-1 ${wide ? 'col-span-2' : ''}`} key={id}>
      <span id={id} className="text-sub font-medium text-ink-2">{label}</span>
      {input}
    </label>
  );
  // The cash notice names Available cash, which sits behind More: open More and go to that box.
  const openCash = () => {
    setMore(true);
    requestAnimationFrame(() => {
      const input = document.querySelector<HTMLInputElement>('input[aria-labelledby="simulation-available-cash"]');
      input?.scrollIntoView?.({ block: 'center' });
      input?.focus({ preventScroll: true });
    });
  };
  const finalBalance = compoundingData[compoundingData.length - 1]?.endBalance ?? availableCash;

  return (
    <div className="space-y-3 pb-20 md:pb-0">
      {/* Two columns from a wide screen: the form left, what it works out right. */}
      <section className="grid gap-3 xl:grid-cols-[360px_1fr]">
        <aside className="terminal-panel h-fit rounded-panel p-3">
          {!activeCurrency && (soloMode || baseCurrency === null) && (
            <div className="mb-3"><CurrencyNotSet leftOut="Amounts here are plain numbers, not in any currency." /></div>
          )}
          {!touched && (
            <p className="mb-3 flex flex-wrap items-center gap-2">
              <Tag kind="caution">Example numbers</Tag>
              <span className="text-sub text-ink-3">Change them to your own.</span>
            </p>
          )}
          {soloMode && (
            <p className="mb-3 text-xs leading-snug text-blue-info">
              Solo treats every amount as {activeCurrency || 'one currency'} and does not convert currencies.
            </p>
          )}
          {/* The two results at the top of the page come from these five; the rest sit behind More. */}
          <div className="grid grid-cols-2 items-end gap-2">
            {field('simulation-ticker', 'Ticker', (
              <input
                type="text"
                value={ticker}
                aria-labelledby="simulation-ticker"
                onChange={(e) => { setTouched(true); setTicker(e.target.value.toUpperCase()); }}
                className="min-h-11 min-w-0 w-full rounded-control border border-line-strong bg-panel px-3 text-body tabular-nums text-ink-title outline-none focus:border-blue-focus/50 focus:ring-1 focus:ring-blue-focus/30"
              />
            ), true)}
            {field('simulation-entry-price', `Entry price ${unit}`, <ScenarioNumber labelId="simulation-entry-price" value={entryPrice} onAccept={accept(setEntryPrice)} min={0} />)}
            {field('simulation-trade-amount', `Trade amount ${unit}`, <ScenarioNumber labelId="simulation-trade-amount" value={tradeAmount} onAccept={accept(setTradeAmount)} min={0} />)}
            {field('simulation-stop-loss', 'Stop loss (%)', <ScenarioNumber labelId="simulation-stop-loss" value={stopPercent} onAccept={accept(setStopPercent)} min={0} />)}
            {field('simulation-target-profit', 'Target profit (%)', <ScenarioNumber labelId="simulation-target-profit" value={targetPercent} onAccept={accept(setTargetPercent)} min={0} />)}
          </div>
          <div id="simulation-more" className={more ? 'mt-2 grid grid-cols-2 items-end gap-2' : 'hidden'}>
            {field('simulation-available-cash', 'Available cash', <ScenarioNumber labelId="simulation-available-cash" value={availableCash} onAccept={accept(setAvailableCash)} min={0} />)}
            {field('simulation-holding-period', 'Holding period (days)', <ScenarioNumber labelId="simulation-holding-period" value={holdingPeriodDays} onAccept={accept(setHoldingPeriodDays)} whole min={1} />)}
            {field('simulation-bull-move', 'Bull move (%)', <ScenarioNumber labelId="simulation-bull-move" value={bullMovePercent} onAccept={accept(setBullMovePercent)} />)}
            {field('simulation-bear-move', 'Bear move (%)', <ScenarioNumber labelId="simulation-bear-move" value={bearMovePercent} onAccept={accept(setBearMovePercent)} />)}
            {field('simulation-monthly-target', 'Monthly target (%)', <ScenarioNumber labelId="simulation-monthly-target" value={monthlyTargetPercent} onAccept={accept(setMonthlyTargetPercent)} min={0} />)}
            {field('simulation-number-of-months', 'Number of months', <ScenarioNumber labelId="simulation-number-of-months" value={numberOfTrades} onAccept={accept(setNumberOfTrades)} whole min={1} />)}
            {field('simulation-assumed-win-rate', 'Assumed win rate (%)', <ScenarioNumber labelId="simulation-assumed-win-rate" value={winRateAssumption} onAccept={accept(setWinRateAssumption)} min={0} max={100} />)}
          </div>
          {winRateAssumption > MEASURED_WIN_RATE_PCT && (
            <p role="note" className={more ? 'mt-2 text-xs leading-snug text-accent' : 'hidden'}>
              {winRateAssumption}% is your assumption. Lyra&apos;s signals have resolved near {MEASURED_WIN_RATE_PCT}% (see Track record), so a higher figure makes the projection look better than anything measured.
            </p>
          )}
          <button
            type="button"
            onClick={() => setMore((open) => !open)}
            aria-expanded={more}
            aria-controls="simulation-more"
            className="mt-1 min-h-11 min-w-11 text-left text-sm text-blue-info"
          >
            {more ? 'Less' : 'More'}
          </button>
        </aside>

        <div className="space-y-3">
          {!scenarioReady ? (
            <div className="terminal-panel rounded-panel p-6 text-center">
              <p className="text-sm font-semibold text-ink-title">
                Enter a ticker and a positive {activeCurrency ? `${activeCurrency} ` : ''}entry price
              </p>
              <p className="mt-1 text-xs text-ink-3">
                Position sizing, risk, and scenario outcomes appear only after
                the inputs are complete.
              </p>
            </div>
          ) : (
            <>
              {/* The two results a reader looks for first, the largest figures on the page. */}
              <section aria-label="If the trade ends at its target or its stop" className="grid grid-cols-2 gap-2">
                {[
                  ['If it hits the target', cur(analysis.riskReward.rewardDollar), toneClass(1), `at ${cur(analysis.sizing.targetPrice)}`, `${formatPercent((analysis.riskReward.rewardDollar / availableCash) * 100)} of cash`],
                  ['If it hits the stop', cur(-analysis.riskReward.riskDollar), toneClass(-1), `at ${cur(analysis.sizing.stopPrice)}`, `${formatPercent(analysis.riskReward.riskPercent)} of cash`],
                ].map(([label, value, tone, price, share]) => (
                  <div className="terminal-panel min-w-0 rounded-panel p-3" key={label}>
                    <p className="text-small text-ink-3">{label}</p>
                    <p className={`numeric mt-[2px] break-words font-mono text-title font-bold tabular-nums [overflow-wrap:anywhere] ${tone}`}>{value}</p>
                    <p className="text-small text-ink-3">{price}</p>
                    <p className="text-small text-ink-3">{share}</p>
                  </div>
                ))}
              </section>
              {tradeAmount > availableCash && (
                <div>
                  <Notice
                    kind="trouble"
                    headline="Larger than your cash"
                    lines={['This trade needs money you have not entered.', 'Its weight is over 100% of your cash.']}
                  />
                  <TextAction label="Change Available cash" onClick={openCash} />
                </div>
              )}

              {/* Three outcomes */}
              <div className="terminal-panel overflow-hidden rounded-panel">
                <h2 className="border-b border-line px-3 py-3 text-body font-semibold text-ink">Three outcomes</h2>
                <div className="overflow-x-auto">
                  <table className="min-w-full text-left text-[12px]">
                    <caption className="sr-only">Bull, base and bear outcomes from the entered trade assumptions</caption>
                    <thead className="bg-chrome font-mono uppercase text-ink-3">
                      <tr>
                        <TableHeading label="Scenario" help="Bull, base and bear assumptions in their original order until a figure is sorted." className={SCENARIO_HEADING} />
                        <TableHeading label="Price move" help="Assumed percentage change from the entry price." className={SCENARIO_HEADING} sortKey="move" sort={scenarioSort} onSort={toggleScenarioSort} />
                        <TableHeading label="Result price" help="Entry price after the assumed move, in the selected currency." className={SCENARIO_HEADING} sortKey="result" sort={scenarioSort} onSort={toggleScenarioSort} />
                        <TableHeading label={`P&L ${unit}`} help="Estimated profit or loss on this trade in the selected currency." className={SCENARIO_HEADING} sortKey="money" sort={scenarioSort} onSort={toggleScenarioSort} />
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
                              {scenarioWords(s.priceMove, stopPercent, targetPercent) || '-'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* The rest of what the numbers work out, each one row that opens in place. Its figure sits under the
              name, never clamped, so no number is cut short on a phone. */}
          <ul className="terminal-panel rounded-panel px-4">
            {scenarioReady && (
              <OpeningRow
                name="Position size"
                preview={`${formatNumber(analysis.sizing.shares, 2)} shares · ${formatPercent(analysis.riskReward.positionWeightPercent, 1)} of cash`}
              >
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-1.5 min-[400px]:grid-cols-3">
                    {[
                      ['Shares', formatNumber(analysis.sizing.shares, 2), 'text-ink-title'],
                      ['Stop price', cur(analysis.sizing.stopPrice), 'text-negative'],
                      ['Target price', cur(analysis.sizing.targetPrice), 'text-positive'],
                    ].map(([label, value, tone]) => (
                      <div key={label}>
                        <p className="text-xs font-medium text-ink-2">{label}</p>
                        <p className={`numeric mt-1 break-words font-mono text-body font-semibold [overflow-wrap:anywhere] ${tone}`}>{value}</p>
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                    {[
                      [`Risk ${unit}`, cur(analysis.riskReward.riskDollar), toneClass(-1)],
                      [`Reward ${unit}`, cur(analysis.riskReward.rewardDollar), toneClass(1)],
                      ['R:R ratio', formatNumber(analysis.riskReward.riskRewardRatio, 2), 'text-ink-title'],
                      ['Risk % capital', formatPercent(analysis.riskReward.riskPercent), toneClass(-1)],
                    ].map(([label, value, tone]) => (
                      <div key={label}>
                        <p className="text-xs font-medium text-ink-2">{label}</p>
                        <p className={`numeric mt-1 break-words font-mono text-body font-semibold [overflow-wrap:anywhere] ${tone}`}>{value}</p>
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      ['Position weight (share of your cash)', formatPercent(analysis.riskReward.positionWeightPercent, 1), 'text-ink-title'],
                      ['Total portfolio exposure', formatPercent(analysis.exposure.totalExposureAfterTrade, 1), 'text-blue-focus'],
                      ['Available capital', cur(availableCash), 'text-ink'],
                      ['Holdings in your book', activePortfolio.length.toString(), 'text-ink'],
                    ].map(([label, value, tone]) => (
                      <div key={label}>
                        <p className="text-xs font-medium text-ink-2">{label}</p>
                        <p className={`numeric mt-1 break-words font-mono text-body font-semibold [overflow-wrap:anywhere] ${tone}`}>{value}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </OpeningRow>
            )}
            {scenarioReady && (
              <OpeningRow
                name="Win rate needed"
                preview={winRateAnalysis ? `${formatPercent(winRateAnalysis.requiredWinRatePercent, 0)} to break even` : 'Needs a stop and a target'}
              >
                {winRateAnalysis ? (
                  <>
                    <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                      {[
                        [`At the target ${unit}`, cur(winRateAnalysis.avgWinDollar), toneClass(1)],
                        [`At the stop ${unit}`, cur(-winRateAnalysis.avgLossDollar), toneClass(-1)],
                        ['Breakeven win %', formatPercent(winRateAnalysis.requiredWinRatePercent, 1), 'text-ink-title'],
                        [`Result per trade ${unit}`, cur(assumptionEv), toneClass(assumptionEv)],
                      ].map(([label, value, tone]) => (
                        <div key={label}>
                          <p className="text-xs font-medium text-ink-2">{label}</p>
                          <p className={`numeric mt-1 break-words font-mono text-body font-semibold [overflow-wrap:anywhere] ${tone}`}>{value}</p>
                        </div>
                      ))}
                    </div>
                    <p className="mt-3 text-xs leading-5 text-ink-2">
                      At your {formatPercent(winRateAssumption, 0)} win-rate assumption, the result per trade is{' '}
                      <span className={toneClass(assumptionEv)}>{cur(assumptionEv)}</span>.
                    </p>
                  </>
                ) : (
                  <p className="text-xs leading-5 text-ink-2">Enter a stop loss and a target profit above 0% to see the win rate this trade needs.</p>
                )}
              </OpeningRow>
            )}
            <OpeningRow
              name="Compounding over months"
              preview={`${money(finalBalance, activeCurrency)} after ${compoundingData.length - 1} months`}
            >
              <CompoundingProjectionChart
                data={compoundingData}
                initialCapital={availableCash}
                currency={activeCurrency}
              />
            </OpeningRow>
          </ul>
          <SourceLine words="Worked out from what you typed. Not a forecast." />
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
          <p className="text-sub font-semibold text-ink">Compounding projection</p>
          <p className="mt-1 text-xs text-ink-2">Growth to {money(finalBalance, currency)} over {data.length - 1} months.</p>
        </div>
        <div className="text-right">
          <p className={`numeric font-mono text-sm font-semibold ${toneClass(totalGain)}`}>{money(totalGain, currency)}</p>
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
        <div className="absolute bottom-2 left-4 right-4 flex justify-between font-mono text-xs text-ink-3">
          <span>Month 0</span>
          <span>Month {data.length - 1}</span>
        </div>
      </div>
    </div>
  );
}
