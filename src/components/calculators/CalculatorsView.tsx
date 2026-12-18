'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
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
import { AmountField, amountProblem, type AmountRange } from '@/components/forms/AmountField';
import { formatCurrency, formatNumber, formatPercent, formatSignedPercent } from '@/lib/format';
import { PageHeader } from '@/components/ScreenKitForms';
import { ICON, SourceLine } from '@/components/ScreenKit';

type Tab = 'compound' | 'dividends' | 'position' | 'cagr' | 'dca' | 'profit';

const tabHints: Record<Tab, string> = {
  compound: 'How a balance grows',
  dividends: 'Income, with or without reinvesting',
  position: 'Shares for the risk you set',
  cagr: 'Yearly rate and doubling time',
  dca: 'Buying the same amount each period',
  profit: 'Risk against reward',
};

const tabLabels: Record<Tab, string> = {
  compound: 'Compound interest',
  dividends: 'Dividends',
  position: 'Position size',
  cagr: 'Growth rate and Rule of 72',
  dca: 'Dollar-cost averaging',
  profit: 'Profit target',
};

/** Under every answer, inside its panel: what the figures are and are not. */
function NotAdvice() {
  return <p className="border-t border-line px-3 py-2 font-sans text-xs text-ink-3">An estimate from what you typed, not advice.</p>;
}

/** The calculator a history entry names, if it names one. */
function calculatorIn(state: unknown): Tab | null {
  const asked = (state as { calculator?: unknown } | null)?.calculator;
  return typeof asked === 'string' && asked in tabLabels ? (asked as Tab) : null;
}

/** A worked explanation that sits behind one tap, under the answer it explains. */
function HowItWorks({ lines }: { lines: string[] }) {
  return (
    <details className="border-t border-line pt-1 font-sans">
      <summary className="flex min-h-11 cursor-pointer items-center text-sub font-medium text-blue-info">How it works</summary>
      <div className="space-y-1 pb-2 text-sub leading-relaxed text-ink-2">
        {lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
    </details>
  );
}

// SVG Line chart helper for light data visualization
function SimpleLineChart({
  data,
  width = 280,
  height = 120,
  label,
}: {
  data: Array<{ x: number; y: number }>;
  width?: number;
  height?: number;
  label: string;
}) {
  if (data.length < 2) return null;

  const minY = Math.min(...data.map((d) => d.y));
  const maxY = Math.max(...data.map((d) => d.y));
  const minX = Math.min(...data.map((d) => d.x));
  const maxX = Math.max(...data.map((d) => d.x));

  const padding = 20;
  const chartWidth = width - 2 * padding;
  const chartHeight = height - 2 * padding;

  const yRange = maxY - minY || 1;
  const xRange = maxX - minX || 1;

  const points = data.map((d) => {
    const x = padding + ((d.x - minX) / xRange) * chartWidth;
    const y = height - padding - ((d.y - minY) / yRange) * chartHeight;
    return `${x},${y}`;
  });

  const pathData = `M ${points.join(' L ')}`;

  return (
    <div className="mt-3 flex flex-col items-center">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-20 w-full" xmlns="http://www.w3.org/2000/svg">
        {/* Grid lines. SVG paint attributes stay literal hexes, byte-equal to the token
            table (line-strong #263241, blue-info #7fb0ff) - var() does not resolve in
            fill=/stroke= attributes; see lyra-ux/notes/2026-08-02-p0.md. Projection lines
            use the blue chart scale, not status green: a balance curve is not a gain/loss. */}
        <line x1={padding} y1={height - padding} x2={width - padding} y2={height - padding} stroke="#263241" strokeWidth="1" />
        <line x1={padding} y1={padding} x2={padding} y2={height - padding} stroke="#263241" strokeWidth="1" />

        {/* Path */}
        <path d={pathData} stroke="#7fb0ff" strokeWidth="2" fill="none" vectorEffect="non-scaling-stroke" />

        {/* Gradient fill under path */}
        <defs>
          <linearGradient id="gradient" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" style={{ stopColor: '#7fb0ff', stopOpacity: 0.2 }} />
            <stop offset="100%" style={{ stopColor: '#7fb0ff', stopOpacity: 0 }} />
          </linearGradient>
        </defs>
        <path
          d={`${pathData} L ${width - padding},${height - padding} L ${padding},${height - padding} Z`}
          fill="url(#gradient)"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <p className="mt-1 text-xs text-ink-3">{label}</p>
    </div>
  );
}

/** Stands where the answer goes while a box is wrong, so the answer never just disappears. */
function FixFirst() {
  return (
    <div className="terminal-panel flex items-center justify-center rounded-panel px-3 py-6 text-center" role="status">
      <div>
        <p className="text-sm font-semibold text-ink-title">Fix the marked box to see the answer</p>
        <p className="mt-1 text-xs text-ink-3">The line under it says what to type. Nothing is worked out from a figure that is wrong.</p>
      </div>
    </div>
  );
}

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
  const [ciCompounding, setCiCompounding] = useState(12);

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
    ...range,
    error: amountProblem(value, range),
  });
  const F = {
    ciPrincipal: field('ci-principal', 'Initial Principal', ciPrincipal, setCiPrincipal, { min: 100, max: 100000, step: 500, unit: '$', most: 100_000_000 }),
    ciMonthly: field('ci-monthly', 'Monthly Contribution', ciMonthly, setCiMonthly, { min: 0, max: 5000, step: 50, unit: '$', most: 100_000_000 }),
    ciRate: field('ci-rate', 'Annual Rate', ciRate, setCiRate, { min: 0, max: 20, step: 0.1, unit: '%' }),
    ciYears: field('ci-years', 'Years', ciYears, setCiYears, { min: 1, max: 50, step: 1, unit: '' }),
    divInvestment: field('div-investment', 'Initial Investment', divInvestment, setDivInvestment, { min: 100, max: 100000, step: 500, unit: '$', most: 100_000_000 }),
    divPrice: field('div-price', 'Share Price', divPrice, setDivPrice, { min: 0.01, max: 1_000_000, step: 0.01, unit: '$', slider: false }),
    divYield: field('div-yield', 'Dividend Yield', divYield, setDivYield, { min: 0, max: 15, step: 0.1, unit: '%' }),
    divGrowth: field('div-growth', 'Annual Dividend Growth', divGrowth, setDivGrowth, { min: 0, max: 10, step: 0.1, unit: '%' }),
    divYears: field('div-years', 'Years', divYears, setDivYears, { min: 1, max: 30, step: 1, unit: '' }),
    posAccount: field('pos-account', 'Account Size', posAccount, setPosAccount, { min: 1000, max: 1000000, step: 5000, unit: '$', most: 100_000_000 }),
    posRisk: field('pos-risk', 'Risk % per Trade', posRisk, setPosRisk, { min: 0.1, max: 5, step: 0.1, unit: '%' }),
    posEntry: field('pos-entry', 'Entry Price', posEntry, setPosEntry, { min: 0.01, max: 1_000_000, step: 0.01, unit: '$', slider: false }),
    posStop: field('pos-stop', 'Stop Loss Price', posStop, setPosStop, { min: 0.01, max: 1_000_000, step: 0.01, unit: '$', slider: false }),
    cagrStart: field('cagr-start', 'Start Value', cagrStart, setCAGRStart, { min: 100, max: 100000, step: 500, unit: '$', most: 100_000_000 }),
    cagrEnd: field('cagr-end', 'End Value', cagrEnd, setCAGREnd, { min: 100, max: 500000, step: 500, unit: '$', most: 100_000_000 }),
    cagrYears: field('cagr-years', 'Years', cagrYears, setCAGRYears, { min: 1, max: 50, step: 1, unit: '' }),
    dcaAmount: field('dca-amount', 'Periodic Amount', dcaAmount, setDcaAmount, { min: 100, max: 10000, step: 100, unit: '$', most: 100_000_000 }),
    dcaPeriods: field('dca-periods', 'Periods (months)', dcaPeriods, setDcaPeriods, { min: 1, max: 120, step: 1, unit: '', integer: true }),
    dcaCurrentPrice: field('dca-current-price', 'Current Price', dcaCurrentPrice, setDcaCurrentPrice, { min: 0.01, max: 1_000_000, step: 0.01, unit: '$', slider: false }),
    dcaAveragePrice: field('dca-average-price', 'Average Price Paid', dcaAveragePrice, setDcaAveragePrice, { min: 0.01, max: 1_000_000, step: 0.01, unit: '$', slider: false }),
    profitEntry: field('profit-entry', 'Entry Price', profitEntry, setProfitEntry, { min: 0.01, max: 1_000_000, step: 0.01, unit: '$', slider: false }),
    profitTarget: field('profit-target', 'Profit Target', profitTarget, setProfitTarget, { min: 0.1, max: 50, step: 0.1, unit: '%' }),
    profitStop: field('profit-stop', 'Stop Loss', profitStop, setProfitStop, { min: 0.1, max: 20, step: 0.1, unit: '%' }),
    profitShares: field('profit-shares', 'Position Size (shares)', profitShares, setProfitShares, { min: 1, max: 10000, step: 1, unit: '' }),
  };
  // A position is sized for a buy, so the stop sits under the entry.
  if (!F.posEntry.error && !F.posStop.error) {
    if (posStop > posEntry) F.posStop.error = 'A stop for a buy sits below the entry. Enter a price under the entry.';
    else if (posStop === posEntry) F.posStop.error = 'Entry and stop are the same, so there is no risk to size. Enter a stop below the entry.';
  }
  const ok = (...names: Array<keyof typeof F>) => names.every((name) => !F[name].error);

  // Results are derived from the inputs on every render. Holding them in state meant each change
  // handler read the value from before the change, so every answer was one input behind and the
  // panels stayed empty until something moved. Nothing is worked out while a box on that
  // calculator is wrong: the panel says so instead (FixFirst).
  const ciResult = ok('ciPrincipal', 'ciMonthly', 'ciRate', 'ciYears') ? calculateCompoundInterest(ciPrincipal, ciMonthly, ciRate, ciYears, ciCompounding) : null;
  const divResult = ok('divInvestment', 'divPrice', 'divYield', 'divGrowth', 'divYears') ? calculateDividends(divInvestment, divPrice, divYield, divYears, divDrip, divGrowth) : null;
  const posResult = ok('posAccount', 'posRisk', 'posEntry', 'posStop') ? calculatePositionSizing(posAccount, posRisk, posEntry, posStop) : null;
  // Whole shares unless the reader asks for the fraction: nobody buys 100.0000 shares.
  const posShares = posResult ? (posPartShares ? posResult.positionSizeShares : Math.floor(posResult.positionSizeShares)) : 0;
  // The exact figure is never hidden: when whole shares are shown and the sum is not whole, a line says it.
  const posExactShares = posResult ? posResult.positionSizeShares : 0;
  const posRoundedDown = !posPartShares && posShares !== posExactShares;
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

  return (
    <div className="space-y-3 pb-20 md:pb-0">
      <PageHeader title={activeTab ? tabLabels[activeTab] : 'Calculators'} onBack={activeTab ? backToList : undefined} />

      {!activeTab && (
        <ul className="terminal-panel rounded-panel px-4" aria-label="The six calculators">
          {(Object.keys(tabLabels) as Tab[]).map((tab) => (
            <li key={tab} className="border-b border-line last:border-b-0">
              <button
                type="button"
                aria-label={tabLabels[tab]}
                aria-describedby={`purpose-${tab}`}
                onClick={() => openTab(tab)}
                className="flex min-h-14 w-full items-center justify-between gap-2 py-2 text-left text-ink hover:text-blue-info"
              >
                <span>
                  <span className="block text-body font-semibold">{tabLabels[tab]}</span>
                  <span className="block text-sub text-ink-3" id={`purpose-${tab}`}>{tabHints[tab]}</span>
                </span>
                <ChevronRight aria-hidden size={18} className="shrink-0 text-ink-3" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* Compound Interest Tab */}
      {activeTab === 'compound' && (
        <section ref={calculator} tabIndex={-1} aria-label={tabLabels[activeTab]} className="scroll-mt-24 grid gap-3 lg:grid-cols-[1fr_1fr]">
          <div className="terminal-panel overflow-hidden rounded-panel">
            <div className="space-y-3 p-3">
              <AmountField {...F.ciPrincipal} />
              <AmountField {...F.ciMonthly} />
              <AmountField {...F.ciRate} />
              <AmountField {...F.ciYears} />
              <div>
                <label htmlFor="ci-compounding" className="block text-sub font-semibold text-ink">Compounding</label>
                <select
                  id="ci-compounding"
                  value={ciCompounding}
                  onChange={(e) => {
                    setCiCompounding(Number(e.target.value));
                  }}
                  className="mt-1 min-h-11 w-full rounded-cell border border-line-strong bg-panel px-2 font-mono text-body text-ink"
                >
                  <option value={1}>Annual</option>
                  <option value={4}>Quarterly</option>
                  <option value={12}>Monthly</option>
                </select>
              </div>
            </div>
          </div>

          {ciResult ? (
          <div className="terminal-panel overflow-hidden rounded-panel">
            <div className="space-y-3 p-3 font-mono text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-xs text-ink-3">Final Balance</p>
                  <p className="mt-1 text-lg font-semibold text-ink">{formatCurrency(ciResult.finalBalance)}</p>
                </div>
                <div>
                  <p className="text-xs text-ink-3">Total Interest</p>
                  <p className="mt-1 text-lg font-semibold text-positive">{formatCurrency(ciResult.totalInterest)}</p>
                </div>
              </div>
              <div>
                <p className="text-xs text-ink-3">Total Contributed</p>
                <p className="mt-1 font-semibold text-ink-title">{formatCurrency(ciResult.totalContributed)}</p>
              </div>
              {ciResult.periodBalances.length > 1 && (
                <SimpleLineChart
                  data={ciResult.periodBalances.map((p) => ({ x: p.period, y: p.balance }))}
                  label="Balance over time"
                />
              )}
            </div>
            <NotAdvice />
          </div>
          ) : (
            <FixFirst />
          )}
        </section>
      )}

      {/* Dividends Tab */}
      {activeTab === 'dividends' && (
        <section ref={calculator} tabIndex={-1} aria-label={tabLabels[activeTab]} className="scroll-mt-24 grid gap-3 lg:grid-cols-[1fr_1fr]">
          <div className="terminal-panel overflow-hidden rounded-panel">
            <div className="space-y-3 p-3">
              <AmountField {...F.divInvestment} />
              <AmountField {...F.divPrice} />
              <AmountField {...F.divYield} />
              <div>
                <label className="flex min-h-11 items-center gap-2 text-sub font-semibold text-ink">
                  <input
                    type="checkbox"
                    checked={divDrip}
                    onChange={(e) => {
                      setDivDrip(e.target.checked);
                    }}
                    className="rounded"
                  />
                  Enable DRIP Reinvestment
                </label>
              </div>
              <AmountField {...F.divGrowth} />
              <AmountField {...F.divYears} />
            </div>
          </div>

          {divResult ? (
          <div className="terminal-panel overflow-hidden rounded-panel">
            <div className="space-y-3 p-3 font-mono text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-xs text-ink-3">Year 1 Income</p>
                  <p className="mt-1 text-lg font-semibold text-ink">{formatCurrency(divResult.year1Income)}</p>
                </div>
                <div>
                  <p className="text-xs text-ink-3">Yield on Cost</p>
                  <p className="mt-1 text-lg font-semibold text-positive">{formatPercent(divResult.yieldOnCost)}</p>
                </div>
              </div>
              <div>
                <p className="text-xs text-ink-3">Total Projected Income</p>
                <p className="mt-1 font-semibold text-ink-title">{formatCurrency(divResult.totalProjectedIncome)}</p>
              </div>
              <div>
                <p className="text-xs text-ink-3">Final Portfolio Value</p>
                <p className="mt-1 font-semibold text-ink-title">{formatCurrency(divResult.finalPortfolioValue)}</p>
              </div>
              <div>
                <p className="text-xs text-ink-3">Final Share Count</p>
                <p className="mt-1 font-semibold text-ink-title">{formatNumber(divResult.finalShareCount, 4)}</p>
              </div>
              {divResult.projectedIncome.length > 1 && (
                <SimpleLineChart
                  data={divResult.projectedIncome.map((p) => ({ x: p.year, y: p.income }))}
                  label="Annual income projection"
                />
              )}
            </div>
            <NotAdvice />
          </div>
          ) : (
            <FixFirst />
          )}
        </section>
      )}

      {/* Position Sizing Tab */}
      {activeTab === 'position' && (
        <section ref={calculator} tabIndex={-1} aria-label={tabLabels[activeTab]} className="scroll-mt-24 grid gap-3 lg:grid-cols-[1fr_1fr]">
          <div className="terminal-panel overflow-hidden rounded-panel">
            <div className="space-y-3 p-3">
              <AmountField {...F.posAccount} />
              <AmountField {...F.posRisk} />
              <AmountField {...F.posEntry} />
              <AmountField {...F.posStop} />
            </div>
          </div>

          {posResult ? (
            <div className="terminal-panel overflow-hidden rounded-panel">
              <div className="space-y-3 p-3 font-mono text-sm">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <p className="text-xs text-ink-3">Position Size</p>
                    <p className="mt-1 text-lg font-semibold text-ink">{formatCurrency(Math.round(posShares * posEntry * 100) / 100)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-ink-3">Shares</p>
                    <p className="mt-1 text-lg font-semibold text-ink">{formatNumber(posShares, posPartShares ? 4 : 0)}</p>
                  </div>
                </div>
                {posShares === 0 && (
                  <p className="text-xs leading-snug text-ink-2">Less than one whole share fits this risk: the exact figure is {formatNumber(posExactShares, 4)}. Tick &quot;Show part shares&quot; to use it.</p>
                )}
                {posRoundedDown && posShares > 0 && (
                  <p className="text-xs leading-snug text-ink-2">Rounded down to whole shares. The exact figure is {formatNumber(posExactShares, 4)}.</p>
                )}
                <label className="flex min-h-11 items-center gap-2 font-sans text-xs text-ink-2">
                  <input type="checkbox" checked={posPartShares} onChange={(e) => setPosPartShares(e.target.checked)} />
                  Show part shares
                </label>
                <div>
                  <p className="text-xs text-ink-3">Risk $ per Trade</p>
                  <p className="mt-1 font-semibold text-negative">{formatCurrency(posResult.riskDollars)}</p>
                </div>
                {/* The old "Risk:Reward Ratio" row duplicated the Shares figure under a wrong
                    label (rMultiple = riskDollars / distanceToStop = the same expression) - removed
                    rather than renamed, it added nothing (2026-08-11 audit). */}
                <div>
                  <p className="text-xs text-ink-3">Max Shares (100% account)</p>
                  <p className="mt-1 font-semibold text-ink-title">{formatNumber(posResult.maxShares, 0)}</p>
                </div>
              </div>
              <div className="border-t border-line px-3 py-2.5">
                <Link
                  href="/plan"
                  className="flex min-h-11 md:min-h-7 md:[@media(pointer:coarse)]:min-h-11 items-center justify-between gap-2 rounded-cell border border-blue-focus/30 bg-blue-tint px-2.5 py-2 text-xs text-blue-info transition hover:border-blue-focus/60"
                >
                  <span>
                    Take this to the <span className="font-semibold">Trade Plan</span> - sizes against a real name and your own
                    cash, then nets round-trip cost and expectancy against it.
                  </span>
                  <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0" />
                </Link>
              </div>
              <NotAdvice />
            </div>
          ) : (
            <FixFirst />
          )}
        </section>
      )}

      {/* CAGR / Rule 72 Tab */}
      {activeTab === 'cagr' && (
        <section ref={calculator} tabIndex={-1} aria-label={tabLabels[activeTab]} className="scroll-mt-24 grid gap-3 lg:grid-cols-[1fr_1fr]">
          <div className="terminal-panel overflow-hidden rounded-panel">
            <div className="space-y-3 p-3">
              <AmountField {...F.cagrStart} />
              <AmountField {...F.cagrEnd} />
              <AmountField {...F.cagrYears} />
            </div>
          </div>

          {cagrResult && r72Result ? (
          <div className="terminal-panel overflow-hidden rounded-panel">
            <div className="space-y-3 p-3 font-mono text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-xs text-ink-3">CAGR</p>
                  <p className="mt-1 text-lg font-semibold text-ink">{formatPercent(cagrResult.cagr)}</p>
                </div>
                <div>
                  <p className="text-xs text-ink-3">Doubling Time</p>
                  <p className="mt-1 text-lg font-semibold text-positive">{r72Result.doublingTimeYears === null ? 'Never at this rate' : `${r72Result.doublingTimeYears.toFixed(1)} years`}</p>
                </div>
              </div>
              <HowItWorks lines={['Dividing 72 by the yearly growth rate estimates how many years an investment takes to double.', doublingSentence(cagrResult.annualGrowthRate * 100)]} />
            </div>
            <NotAdvice />
          </div>
          ) : (
            <FixFirst />
          )}
        </section>
      )}

      {/* DCA Tab */}
      {activeTab === 'dca' && (
        <section ref={calculator} tabIndex={-1} aria-label={tabLabels[activeTab]} className="scroll-mt-24 grid gap-3 lg:grid-cols-[1fr_1fr]">
          <div className="terminal-panel overflow-hidden rounded-panel">
            <div className="space-y-3 p-3">
              <AmountField {...F.dcaAmount} />
              <AmountField {...F.dcaPeriods} />
              <AmountField {...F.dcaCurrentPrice} />
              <AmountField {...F.dcaAveragePrice} />
            </div>
          </div>

          {dcaResult ? (
          <div className="terminal-panel overflow-hidden rounded-panel">
            <div className="space-y-3 p-3 font-mono text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-xs text-ink-3">Total Units</p>
                  <p className="mt-1 text-lg font-semibold text-ink">{formatNumber(dcaResult.totalUnits, 4)}</p>
                </div>
                <div>
                  <p className="text-xs text-ink-3">Avg Cost/Unit</p>
                  <p className="mt-1 text-lg font-semibold text-ink-title">${dcaResult.averageCostPerUnit.toFixed(2)}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-xs text-ink-3">Total Invested</p>
                  <p className="mt-1 font-semibold text-ink-title">{formatCurrency(dcaResult.totalInvested)}</p>
                </div>
                <div>
                  <p className="text-xs text-ink-3">Current Value</p>
                  <p className="mt-1 font-semibold text-ink-title">{formatCurrency(dcaResult.currentValue)}</p>
                </div>
              </div>
              <div>
                <p className="text-xs text-ink-3">Gain/Loss</p>
                <p className={`mt-1 text-lg font-semibold ${dcaResult.gainLoss >= 0 ? 'text-positive' : 'text-negative'}`}>
                  {formatCurrency(dcaResult.gainLoss)} {formatSignedPercent(dcaResult.gainLossPercent)}
                </p>
              </div>
            </div>
            <NotAdvice />
          </div>
          ) : (
            <FixFirst />
          )}
        </section>
      )}

      {/* Profit Target Tab */}
      {activeTab === 'profit' && (
        <section ref={calculator} tabIndex={-1} aria-label={tabLabels[activeTab]} className="scroll-mt-24 grid gap-3 lg:grid-cols-[1fr_1fr]">
          <div className="terminal-panel overflow-hidden rounded-panel">
            <div className="space-y-3 p-3">
              <AmountField {...F.profitEntry} />
              <AmountField {...F.profitTarget} />
              <AmountField {...F.profitStop} />
              <AmountField {...F.profitShares} />
            </div>
          </div>

          {profitResult ? (
            <div className="terminal-panel overflow-hidden rounded-panel">
              <div className="space-y-3 p-3 font-mono text-sm">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <p className="text-xs text-ink-3">Target Price</p>
                    <p className="mt-1 text-lg font-semibold text-ink">${profitResult.targetPrice.toFixed(2)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-ink-3">Risk:Reward</p>
                    {/* Tinted by a stated threshold (>= 1 favourable) - hardcoded green
                        painted a 1:0.01 setup as favourable (2026-08-14 audit). */}
                    <p className={`mt-1 text-lg font-semibold ${profitResult.riskRewardRatio !== null && profitResult.riskRewardRatio >= 1 ? 'text-positive' : 'text-ink-title'}`}>{profitResult.riskRewardRatio === null ? 'No stop set' : `1:${profitResult.riskRewardRatio.toFixed(2)}`}</p>
                  </div>
                </div>
                <div>
                  <p className="text-xs text-ink-3">Profit @ Target</p>
                  <p className="mt-1 font-semibold text-positive">{formatCurrency(profitResult.profitAtTarget)}</p>
                </div>
                <div>
                  <p className="text-xs text-ink-3">Win Rate Required (breakeven)</p>
                  <p className="mt-1 font-semibold text-ink-title">{profitResult.winRateRequired === null ? 'No stop set' : `${profitResult.winRateRequired.toFixed(1)}%`}</p>
                </div>
                <HowItWorks
                  lines={
                    profitResult.winRateRequired === null
                      ? ['Set a stop loss above 0% to see the win rate you need to break even.']
                      : [`If you win ${profitResult.winRateRequired.toFixed(1)}% of trades at this risk-reward ratio, you break even.`, 'The higher your win rate, the more profitable.']
                  }
                />
              </div>
              <NotAdvice />
            </div>
          ) : (
            <FixFirst />
          )}
        </section>
      )}

      {/* Inside a calculator the not-advice line under the answer already says where the figure comes
          from, so only the link to How it works follows; the list keeps its source line. */}
      {activeTab ? (
        <p className="text-xs leading-relaxed text-ink-3">
          <Link href="/account/how-it-works" className="inline-block py-[calc((44px-1lh)/2)] -my-[calc((44px-1lh)/2)] text-blue-info underline underline-offset-2 hover:text-ink">
            How it works
          </Link>
        </p>
      ) : (
        <SourceLine words="Estimates from what you type." />
      )}
    </div>
  );
}
