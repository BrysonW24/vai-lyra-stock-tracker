'use client';

import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { Calculator, CircleDollarSign, Clock, PieChart, Plus, Trophy, type LucideIcon } from 'lucide-react';
import {
  calculateCompoundInterest,
  calculateDividends,
  calculatePositionSizing,
  calculateCAGR,
  calculateRule72,
  doublingSentence,
  calculateDCA,
  calculateProfitTarget,
} from '@/lib/calculators';
import { HandsOver } from '@/components/HandsOver';
import { AmountField, amountProblem, type AmountRange } from '@/components/forms/AmountField';
import { lossAtStop } from '@/lib/edge/costs';
import { formatCurrency, formatPercent, formatSignedPercent, formatWholeCurrency } from '@/lib/format';
import { BackRow, Chips, OpeningRow, PageHeader, SwitchRow } from '@/components/ScreenKitForms';
import { Action, EmptyState, HeadlineFigure, PlainRow, SourceLine, type TileGroup } from '@/components/ScreenKit';

type Tab = 'compound' | 'dividends' | 'position' | 'cagr' | 'dca' | 'profit';

/** The six, in the drawing's order: name, what it works out, tile. A no-break space keeps "Rule of 72" whole at 320. */
const CALCULATORS: Record<Tab, { name: string; says: string; icon: LucideIcon; group: TileGroup }> = {
  compound: { name: 'Compound interest', says: 'How a balance grows', icon: PieChart, group: 'desk' },
  dividends: { name: 'Dividends', says: 'Income, with or without reinvesting', icon: CircleDollarSign, group: 'discover' },
  position: { name: 'Position size', says: 'Shares for the risk you set', icon: Calculator, group: 'desk' },
  cagr: { name: 'Growth rate and Rule\u00a0of\u00a072', says: 'Yearly rate and doubling time', icon: Clock, group: 'desk' },
  dca: { name: 'Dollar-cost averaging', says: 'Buying the same amount each period', icon: Plus, group: 'discover' },
  profit: { name: 'Profit target', says: 'Risk against reward', icon: Trophy, group: 'desk' },
};

/** The calculator a history entry names, if it names one. */
function calculatorIn(state: unknown): Tab | null {
  const asked = (state as { calculator?: unknown } | null)?.calculator;
  return typeof asked === 'string' && asked in CALCULATORS ? (asked as Tab) : null;
}

/** Whole dollars where there are no cents, as drawn ("$1,275"); the cents when there are some. */
const money = (value: number) => (Number.isInteger(value) ? formatWholeCurrency(value) : formatCurrency(value));
/** Shares and units, with a fraction only when there is one. */
const count = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 4 });
const years = (value: number) => `${count(value)} ${value === 1 ? 'year' : 'years'}`;

/**
 * How a figure moves over the years, as drawn: a line over a light fill. Blue, not the drawing's green: a
 * chart here is never a gain or a loss (lyra-ux/PATTERNS.md).
 */
function GrowthChart({ values, label, caption }: { values: number[]; label: string; caption?: string }) {
  if (values.length < 2) return null;
  const low = Math.min(...values);
  const range = Math.max(...values) - low;
  // A figure that never moves is a level line in the middle, not one on the floor.
  const points = values.map((value, i) => `${((300 * i) / (values.length - 1)).toFixed(2)} ${(range > 0 ? 90 - ((value - low) / range) * 76 : 50).toFixed(2)}`);
  const line = `M ${points.join(' L ')}`;
  return (
    <div className="terminal-panel rounded-panel p-4">
      {caption ? <p className="mb-1 text-xs text-ink-3">{caption}</p> : null}
      <svg role="img" aria-label={label} className="h-24 w-full" viewBox="0 0 300 100" preserveAspectRatio="none">
        <path d={`${line} L 300 100 L 0 100 Z`} className="fill-blue-focus opacity-10" />
        <path d={line} fill="none" className="stroke-blue-focus" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}

/** One calculator, as drawn: its boxes, the answer as the largest thing under them, then the rest in rows. */
function CalculatorStep({ name, focus, boxes, choice, answer }: {
  name: string;
  focus: Ref<HTMLElement>;
  boxes: ReactNode;
  /** A choice that is not a figure, under the boxes. */
  choice?: ReactNode;
  /** Null while a box is wrong: nothing is worked out from it. */
  answer: { figure: ReactNode; line?: string; limit?: string; rows?: ReactNode; chart?: ReactNode; next?: ReactNode } | null;
}) {
  return (
    <section ref={focus} tabIndex={-1} aria-label={name} className="grid scroll-mt-24 gap-3 lg:grid-cols-2 lg:items-start">
      <div className="terminal-panel space-y-3 rounded-panel p-4">
        <div className="grid grid-cols-2 items-end gap-x-2 gap-y-3">{boxes}</div>
        {choice}
      </div>
      {answer ? (
        <div className="min-w-0 space-y-3">
          <section aria-label="Answer" className="px-1">
            {answer.figure}
            {answer.line ? <p className="mt-[2px] text-sub text-ink-3">{answer.line}</p> : null}
            {/* A limit the answer runs past, in the ink of the figure it is about. */}
            {answer.limit ? <p className="mt-[2px] text-sub text-ink">{answer.limit}</p> : null}
          </section>
          {answer.rows ? <ul className="terminal-panel rounded-panel px-4">{answer.rows}</ul> : null}
          {answer.chart}
          {answer.next}
          <SourceLine words="An estimate from what you typed, not advice." />
        </div>
      ) : (
        <div role="status" className="terminal-panel rounded-panel">
          <EmptyState line="Fix the marked box to see the answer." />
        </div>
      )}
    </section>
  );
}

/** A worked explanation behind one tap, in the rows it explains. */
const explained = (name: string, lines: string[]) => (
  <OpeningRow name={name}>
    <div className="space-y-1">
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  </OpeningRow>
);

export function CalculatorsView() {
  const calculator = useRef<HTMLElement>(null);
  // The list of six comes first; a calculator opens on its own step at the same address. The step is
  // a history entry, so Back (the button or the phone's own gesture) returns to the list.
  const [activeTab, setActiveTab] = useState<Tab | null>(null);
  useEffect(() => {
    // A reload opens on the list, but the entry it reloaded may still name a calculator: clear it
    // (keeping Next's own state), or Back from the next calculator would land on the old one.
    const state = window.history.state as Record<string, unknown> | null;
    if (calculatorIn(state)) {
      const { calculator: _stale, ...rest } = state ?? {};
      window.history.replaceState(rest, '', window.location.href);
    }
    const onPop = (event: PopStateEvent) => setActiveTab(calculatorIn(event.state));
    // A page restored from the back/forward cache shows the step its entry names.
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) setActiveTab(calculatorIn(window.history.state));
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('pageshow', onShow);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('pageshow', onShow);
    };
  }, []);
  const openTab = (tab: Tab) => {
    setActiveTab(tab);
    const state = window.history.state as Record<string, unknown> | null;
    window.history.pushState({ ...(state ?? {}), calculator: tab }, '', window.location.href);
    requestAnimationFrame(() => {
      calculator.current?.focus({ preventScroll: true });
      window.scrollTo?.({ top: 0 });
    });
  };
  const backToList = () => {
    if (calculatorIn(window.history.state)) window.history.back();
    else setActiveTab(null);
  };

  // Compound Interest state
  const [ciPrincipal, setCiPrincipal] = useState(10000);
  const [ciMonthly, setCiMonthly] = useState(500);
  const [ciRate, setCiRate] = useState(7);
  const [ciYears, setCiYears] = useState(10);
  const [compounding, setCompounding] = useState<'1' | '4' | '12'>('12');

  // Dividend state
  const [divInvestment, setDivInvestment] = useState(10000);
  const [divPrice, setDivPrice] = useState(50);
  const [divYield, setDivYield] = useState(3.5);
  const [divYears, setDivYears] = useState(10);
  const [divDrip, setDivDrip] = useState(false);
  const [divGrowth, setDivGrowth] = useState(0);

  // Position Sizing state
  const [posAccount, setPosAccount] = useState(50000);
  const [posRisk, setPosRisk] = useState(1);
  const [posEntry, setPosEntry] = useState(100);
  const [posStop, setPosStop] = useState(95);
  // The boxes start on an example. Only what the reader has typed over is theirs to take to a trade plan.
  const [posTyped, setPosTyped] = useState({ account: false, risk: false, entry: false, stop: false });
  const typing = (what: keyof typeof posTyped, set: (value: number) => void) => (value: number) => {
    setPosTyped((typed) => ({ ...typed, [what]: true }));
    set(value);
  };

  // CAGR state
  const [cagrStart, setCAGRStart] = useState(10000);
  const [cagrEnd, setCAGREnd] = useState(20000);
  const [cagrYears, setCAGRYears] = useState(5);

  // DCA state
  const [dcaAmount, setDcaAmount] = useState(1000);
  const [dcaPeriods, setDcaPeriods] = useState(12);
  const [dcaCurrentPrice, setDcaCurrentPrice] = useState(50);
  const [dcaAveragePrice, setDcaAveragePrice] = useState(48);

  // Profit Target state
  const [profitEntry, setProfitEntry] = useState(100);
  const [profitTarget, setProfitTarget] = useState(10);
  const [profitStop, setProfitStop] = useState(5);
  const [profitShares, setProfitShares] = useState(100);

  const [posPartShares, setPosPartShares] = useState(false);

  // Every figure box: its label, its range, and what is wrong with what is in it right now.
  const field = (id: string, label: string, value: number, onChange: (value: number) => void, range: AmountRange) => ({
    id,
    label,
    value,
    onChange,
    integer: range.integer,
    error: amountProblem(value, range),
  });
  const MONEY = { max: 100_000_000, unit: '$' } as const;
  const PRICE = { min: 0.01, max: 1_000_000, unit: '$', price: true } as const;
  const F = {
    ciPrincipal: field('ci-principal', 'Start with', ciPrincipal, setCiPrincipal, { min: 100, ...MONEY }),
    ciMonthly: field('ci-monthly', 'Add each month', ciMonthly, setCiMonthly, { min: 0, ...MONEY }),
    ciRate: field('ci-rate', 'Yearly rate %', ciRate, setCiRate, { min: 0, max: 20, unit: '%' }),
    ciYears: field('ci-years', 'Years', ciYears, setCiYears, { min: 1, max: 50, integer: true }),
    divInvestment: field('div-investment', 'Start with', divInvestment, setDivInvestment, { min: 100, ...MONEY }),
    divPrice: field('div-price', 'Share price', divPrice, setDivPrice, PRICE),
    divYield: field('div-yield', 'Dividend yield %', divYield, setDivYield, { min: 0, max: 15, unit: '%' }),
    divGrowth: field('div-growth', 'Dividend growth\u00a0%', divGrowth, setDivGrowth, { min: 0, max: 10, unit: '%' }),
    divYears: field('div-years', 'Years', divYears, setDivYears, { min: 1, max: 30, integer: true }),
    posAccount: field('pos-account', 'Account', posAccount, typing('account', setPosAccount), { min: 1000, ...MONEY }),
    posRisk: field('pos-risk', 'Risk % a trade', posRisk, typing('risk', setPosRisk), { min: 0.1, max: 5, unit: '%' }),
    posEntry: field('pos-entry', 'Entry price', posEntry, typing('entry', setPosEntry), PRICE),
    posStop: field('pos-stop', 'Stop price', posStop, typing('stop', setPosStop), PRICE),
    cagrStart: field('cagr-start', 'Start value', cagrStart, setCAGRStart, { min: 100, ...MONEY }),
    cagrEnd: field('cagr-end', 'End value', cagrEnd, setCAGREnd, { min: 100, ...MONEY }),
    cagrYears: field('cagr-years', 'Years', cagrYears, setCAGRYears, { min: 1, max: 50 }),
    dcaAmount: field('dca-amount', 'Amount each month', dcaAmount, setDcaAmount, { min: 100, ...MONEY }),
    dcaPeriods: field('dca-periods', 'Months', dcaPeriods, setDcaPeriods, { min: 1, max: 120, integer: true }),
    dcaCurrentPrice: field('dca-current-price', 'Price now', dcaCurrentPrice, setDcaCurrentPrice, PRICE),
    dcaAveragePrice: field('dca-average-price', 'Average price paid', dcaAveragePrice, setDcaAveragePrice, PRICE),
    profitEntry: field('profit-entry', 'Entry price', profitEntry, setProfitEntry, PRICE),
    profitShares: field('profit-shares', 'Shares', profitShares, setProfitShares, { min: 1, max: 10000 }),
    profitTarget: field('profit-target', 'Target %', profitTarget, setProfitTarget, { min: 0.1, max: 50, unit: '%' }),
    profitStop: field('profit-stop', 'Stop loss %', profitStop, setProfitStop, { min: 0.1, max: 20, unit: '%' }),
  };
  // A position is sized for a buy, so the stop sits under the entry.
  if (!F.posEntry.error && !F.posStop.error) {
    if (posStop > posEntry) F.posStop.error = 'A stop for a buy sits below the entry. Enter a price under the entry.';
    else if (posStop === posEntry) F.posStop.error = 'Entry and stop are the same, so there is no risk to size. Enter a stop below the entry.';
  }
  type Box = keyof typeof F;
  const ok = (...names: Box[]) => names.every((name) => !F[name].error);
  // The lines about wrong boxes sit together under the form, so with more than one each names its box.
  const boxes = (...names: Box[]) => {
    const several = names.filter((name) => F[name].error).length > 1;
    return names.map((name) => {
      const { error, ...box } = F[name];
      return <AmountField key={box.id} {...box} error={error && several ? `${box.label}: ${error}` : error} />;
    });
  };

  // Results are derived from the inputs on every render. Holding them in state meant each change
  // handler read the value from before the change, so every answer was one input behind and the
  // panels stayed empty until something moved. Nothing is worked out while a box on that
  // calculator is wrong: the panel says so instead (CalculatorStep).
  const ciResult = ok('ciPrincipal', 'ciMonthly', 'ciRate', 'ciYears') ? calculateCompoundInterest(ciPrincipal, ciMonthly, ciRate, ciYears, Number(compounding)) : null;
  const divResult = ok('divInvestment', 'divPrice', 'divYield', 'divGrowth', 'divYears') ? calculateDividends(divInvestment, divPrice, divYield, divYears, divDrip, divGrowth) : null;
  const posResult = ok('posAccount', 'posRisk', 'posEntry', 'posStop') ? calculatePositionSizing(posAccount, posRisk, posEntry, posStop) : null;
  // Whole shares unless the reader asks for the fraction: nobody buys 100.0000 shares.
  const posExactShares = posResult ? posResult.positionSizeShares : 0;
  const posShares = !posResult ? 0 : posPartShares ? posExactShares : posResult.wholeShares;
  const posAtStop = posResult && posShares > 0 ? lossAtStop(posShares, { entryPrice: posEntry, stopPrice: posStop }) : null;
  const cents = (value: number) => Math.round(value * 100) / 100;
  // The risk sets the size, not the account: a stop close to the entry can size more shares than the account buys.
  const posOver = posResult !== null && cents(posShares * posEntry) > posAccount;
  const cagrResult = ok('cagrStart', 'cagrEnd', 'cagrYears') ? calculateCAGR(cagrStart, cagrEnd, cagrYears) : null;
  const r72Result = cagrResult ? calculateRule72(cagrResult.annualGrowthRate * 100) : null;

  // Deterministic price path: straight interpolation from average to current price, so the same
  // inputs always give the same answer.
  const dcaOk = ok('dcaAmount', 'dcaPeriods', 'dcaCurrentPrice', 'dcaAveragePrice');
  const dcaPrices = Array.from({ length: dcaOk ? dcaPeriods : 0 }, (_, i) => {
    const t = dcaPeriods > 1 ? i / (dcaPeriods - 1) : 0;
    return dcaAveragePrice + t * (dcaCurrentPrice - dcaAveragePrice);
  });
  const dcaResult = dcaOk ? calculateDCA(dcaAmount, dcaPeriods, dcaPrices, dcaCurrentPrice) : null;
  const profitResult = ok('profitEntry', 'profitTarget', 'profitStop', 'profitShares') ? calculateProfitTarget(profitEntry, profitTarget, profitStop, profitShares) : null;
  const noProfitRatio = profitStop > 0 ? 'Costs use up the target' : 'No stop set';

  return (
    <div className="space-y-3 pb-20 md:pb-0">
      {activeTab && <BackRow label="Calculators" onBack={backToList} />}
      <PageHeader title={activeTab ? CALCULATORS[activeTab].name : 'Calculators'} />

      {!activeTab && (
        <>
          <ul className="terminal-panel rounded-panel px-4" aria-label="The six calculators">
            {(Object.keys(CALCULATORS) as Tab[]).map((tab) => {
              const { name, says, icon, group } = CALCULATORS[tab];
              return <PlainRow key={tab} name={name} second={says} icon={icon} group={group} chevron onClick={() => openTab(tab)} />;
            })}
          </ul>
          <SourceLine words="Estimates from what you type." />
        </>
      )}

      {activeTab === 'compound' && (
        <CalculatorStep
          name={CALCULATORS.compound.name}
          focus={calculator}
          boxes={boxes('ciPrincipal', 'ciMonthly', 'ciRate', 'ciYears')}
          choice={
            <Chips
              label="Compounding"
              value={compounding}
              onChange={setCompounding}
              options={[
                { value: '1', label: 'Yearly' },
                { value: '4', label: 'Quarterly' },
                { value: '12', label: 'Monthly' },
              ]}
            />
          }
          answer={
            ciResult && {
              figure: <HeadlineFigure label="Final balance" value={formatWholeCurrency(ciResult.finalBalance)} />,
              line: `You put in ${formatWholeCurrency(ciResult.totalContributed)}. Interest ${formatWholeCurrency(ciResult.totalInterest)}.`,
              chart: <GrowthChart values={[ciPrincipal, ...ciResult.periodBalances.map((point) => point.balance)]} label="The balance over time" />,
            }
          }
        />
      )}

      {activeTab === 'dividends' && (
        <CalculatorStep
          name={CALCULATORS.dividends.name}
          focus={calculator}
          boxes={boxes('divInvestment', 'divPrice', 'divYield', 'divGrowth', 'divYears')}
          choice={
            <ul>
              <SwitchRow name="Reinvest dividends" checked={divDrip} onChange={setDivDrip} />
            </ul>
          }
          answer={
            divResult && {
              figure: <HeadlineFigure label="Income in year 1" value={money(divResult.year1Income)} />,
              line: `${formatWholeCurrency(divResult.totalProjectedIncome)} over ${years(divYears)}.`,
              rows: (
                <>
                  <PlainRow tall name="Yield on cost" value={formatPercent(divResult.yieldOnCost)} />
                  <PlainRow tall name={`Value after ${years(divYears)}`} value={formatWholeCurrency(divResult.finalPortfolioValue)} />
                  <PlainRow tall name="Shares at the end" value={count(divResult.finalShareCount)} />
                </>
              ),
              chart: <GrowthChart values={divResult.projectedIncome.map((point) => point.income)} label="Income each year" caption="Income each year" />,
            }
          }
        />
      )}

      {activeTab === 'position' && (
        <CalculatorStep
          name={CALCULATORS.position.name}
          focus={calculator}
          boxes={boxes('posAccount', 'posRisk', 'posEntry', 'posStop')}
          answer={
            posResult && {
              figure: <HeadlineFigure label="Position size" value={count(posShares)} unit={posShares === 1 ? 'share' : 'shares'} />,
              // The exact figure is never hidden: when whole shares are shown and the sum is not whole, a line says it.
              line:
                posAtStop === null
                  ? posExactShares === 0
                    ? 'No share fits: the cost to buy and sell alone is over this risk.'
                    : `Less than one whole share fits this risk: the exact figure is ${count(posExactShares)}.`
                  : // What these shares lose at the stop with the cost to buy and sell, never over the limit.
                    `${money(cents(posShares * posEntry))}, risking ${money(posAtStop.loss)} with costs.`,
              limit: posOver ? `More than the ${money(posAccount)} account can hold.` : undefined,
              rows: (
                <>
                  <PlainRow tall name="Risk a trade" value={money(posResult.riskDollars)} />
                  {posAtStop && <PlainRow tall name="Cost to buy and sell" second="Lyra's estimate, no currency cost" value={money(posAtStop.cost.roundTripCost)} />}
                  <PlainRow tall name="Most you could hold" value={`${count(posResult.maxShares)} ${posResult.maxShares === 1 ? 'share' : 'shares'}`} />
                  <SwitchRow
                    name="Show part shares"
                    second={posShares > 0 && posShares !== posExactShares ? `Rounded down from ${count(posExactShares)}` : undefined}
                    checked={posPartShares}
                    onChange={setPosPartShares}
                  />
                </>
              ),
              next: (
                <HandsOver
                  to="plan"
                  figures={{
                    account: posTyped.account ? posAccount : undefined,
                    riskPct: posTyped.risk ? posRisk : undefined,
                    prices: posTyped.entry ? { entry: posEntry, stop: posTyped.stop ? posStop : undefined } : undefined,
                  }}
                >
                  <Action href="/plan" wide>
                    Take this to a trade plan
                  </Action>
                </HandsOver>
              ),
            }
          }
        />
      )}

      {activeTab === 'cagr' && (
        <CalculatorStep
          name={CALCULATORS.cagr.name}
          focus={calculator}
          boxes={boxes('cagrStart', 'cagrEnd', 'cagrYears')}
          answer={
            cagrResult &&
            r72Result && {
              figure: <HeadlineFigure label="Growth rate (CAGR)" value={formatPercent(cagrResult.cagr)} unit="a year" />,
              rows: (
                <>
                  <PlainRow tall name="Doubling time" value={r72Result.doublingTimeYears === null ? 'Never at this rate' : `${r72Result.doublingTimeYears.toFixed(1)} years`} />
                  {explained('How the Rule of 72 works', ['Dividing 72 by the yearly growth rate estimates how many years an investment takes to double.', doublingSentence(cagrResult.annualGrowthRate * 100)])}
                </>
              ),
            }
          }
        />
      )}

      {activeTab === 'dca' && (
        <CalculatorStep
          name={CALCULATORS.dca.name}
          focus={calculator}
          boxes={boxes('dcaAmount', 'dcaPeriods', 'dcaCurrentPrice', 'dcaAveragePrice')}
          answer={
            dcaResult && {
              figure: (
                <HeadlineFigure
                  label="Worth now"
                  value={money(dcaResult.currentValue)}
                  change={`${dcaResult.gainLoss > 0 ? '+' : ''}${money(dcaResult.gainLoss)} (${formatSignedPercent(dcaResult.gainLossPercent)})`}
                  tone={dcaResult.gainLoss > 0 ? 'up' : dcaResult.gainLoss < 0 ? 'down' : 'flat'}
                />
              ),
              line: `You put in ${money(dcaResult.totalInvested)}.`,
              rows: (
                <>
                  <PlainRow tall name="Units bought" value={count(dcaResult.totalUnits)} />
                  <PlainRow tall name="Average cost" value={formatCurrency(dcaResult.averageCostPerUnit)} />
                </>
              ),
            }
          }
        />
      )}

      {activeTab === 'profit' && (
        <CalculatorStep
          name={CALCULATORS.profit.name}
          focus={calculator}
          boxes={boxes('profitEntry', 'profitShares', 'profitTarget', 'profitStop')}
          answer={
            profitResult && {
              figure: <HeadlineFigure label="Target price" value={formatCurrency(profitResult.targetPrice)} />,
              line: `${money(Math.abs(profitResult.profitAtTarget))} ${profitResult.profitAtTarget < 0 ? 'loss' : 'profit'} at the target after costs.`,
              rows: (
                <>
                  {/* Tinted by a stated threshold (>= 1 favourable) - hardcoded green
                      painted a 1:0.01 setup as favourable (2026-08-14 audit). */}
                  <PlainRow
                    tall
                    name="Risk to reward"
                    value={profitResult.riskRewardRatio === null ? noProfitRatio : `1:${profitResult.riskRewardRatio.toFixed(2)}`}
                    tone={profitResult.riskRewardRatio !== null && profitResult.riskRewardRatio >= 1 ? 'up' : 'flat'}
                  />
                  <PlainRow tall name="Cost to buy and sell" second="Lyra's estimate, no currency cost" value={money(profitResult.tradeCost)} />
                  <PlainRow tall name="Win rate to break even" value={profitResult.winRateRequired === null ? noProfitRatio : `${profitResult.winRateRequired.toFixed(1)}%`} />
                  {explained(
                    'How breaking even works',
                    profitResult.winRateRequired === null
                      ? [profitStop > 0 ? 'The cost to buy and sell uses up all this target makes, so even a win makes no money.' : 'Set a stop loss above 0% to see the win rate you need to break even.']
                      : [`If you win ${profitResult.winRateRequired.toFixed(1)}% of trades at this risk-reward ratio, you break even.`, 'The higher your win rate, the more profitable.'],
                  )}
                </>
              ),
            }
          }
        />
      )}
    </div>
  );
}
