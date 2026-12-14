'use client';
import { TAP } from '@/lib/tap';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { buildTradePlan, renderTradePlanText, type TradePlanFlag } from '@/lib/edge/trade-plan';
import type { ExpectancyInput } from '@/lib/edge/expectancy';
import { FIELD_INVALID_CLASS, FieldError, fieldErrorProps } from '@/components/forms/FieldError';
import { planProblems } from '@/components/forms/checks';
import { formatCurrency } from '@/lib/format';
import { loadLocalWatchlist, WATCHLIST_CHANGED_EVENT } from '@/lib/local-watchlist';
import {
  loadLocalHoldings,
  PORTFOLIO_CHANGED_EVENT,
} from '@/lib/local-portfolio';
import {
  loadOnboardingSummary,
  ONBOARDING_SUMMARY_CHANGED_EVENT,
} from '@/lib/onboarding-summary';

/**
 * The trade plan surface - the decision-moment version of the position-size calculator, sized
 * against the user's OWN capital. It floors to whole shares, models realistic small-account costs
 * (fixed commission + FX + liquidity-scaled slippage), nets expectancy against that friction, and
 * surfaces honest risk flags. Research only: it shows sizing and cost math, never a buy/sell call.
 * All math is the pure `buildTradePlan`, run live in the browser - no server round trip.
 */

export interface PlanSymbolContext {
  symbol: string;
  name?: string;
  close: number;
  status: string;
  liquidity?: number;
  lifecycleStage?: string;
  outcome: ExpectancyInput | null;
  provenance?: 'illustrative' | 'measured';
  /** Human label for the name's theme/cohort (drives the concentration guard note). */
  themeLabel?: string;
  /** Capital already deployed in the SAME theme as this name (from open positions). */
  sameThemeValue?: number;
}

interface Props {
  /** Names the reader holds or watches (account mode; Solo reads its own from this browser). */
  mine?: readonly string[];
  symbols: PlanSymbolContext[];
  defaultAccountSize: number;
  baseCurrency: string;
  defaultMaxPositionPct: number;
  crossCurrencyDefault: boolean;
  hasCapitalOnFile: boolean;
  /** Total value already deployed in open positions - enables the portfolio-heat guard. Undefined when unknown. */
  openPositionsValue?: number;
  soloMode?: boolean;
}

const FLAG_META: Record<TradePlanFlag, { label: string; tone: 'danger' | 'warn' | 'info' }> = {
  'stop-missing': { label: 'No stop set', tone: 'warn' },
  'capital-too-small': { label: 'Priced out of reach for this account', tone: 'danger' },
  'exceeds-account': { label: 'Would require leverage', tone: 'danger' },
  'over-concentration': { label: 'Capped by the concentration limit', tone: 'info' },
  'portfolio-heat-high': { label: 'Portfolio over-deployed', tone: 'warn' },
  'theme-concentration': { label: 'Concentrated in one theme', tone: 'warn' },
  'cost-drag-high': { label: 'High round-trip friction', tone: 'warn' },
  'cost-exceeds-edge': { label: 'Costs wipe out the edge', tone: 'danger' },
  'negative-expectancy': { label: 'Negative expectancy', tone: 'danger' },
  'illiquid-for-size': { label: 'Thin liquidity', tone: 'warn' },
  'wide-stop': { label: 'Wide stop - large risk per share', tone: 'warn' },
  'lottery-tier': { label: 'Lottery-tier (concept stage)', tone: 'warn' },
};

const toneClass: Record<'danger' | 'warn' | 'info', string> = {
  danger: 'border-negative-soft/40 bg-negative/10 text-negative-soft',
  warn: 'border-accent-border/60 bg-accent-tint/60 text-accent',
  info: 'border-blue-focus/40 bg-blue-tint/60 text-blue-info',
};

const labelCls = 'text-[11px] max-md:text-xs uppercase tracking-[0.14em] text-ink-3';
const glossCls = 'mt-1.5 text-xs leading-relaxed text-ink-3';
const NO_NAMES: readonly string[] = [];
const inputCls = 'mt-1 min-h-[44px] w-full rounded-cell border border-line-strong bg-panel px-2 py-1 font-mono text-sm text-ink focus:border-blue-focus focus:outline-none sm:min-h-0';

function planNumber(value: number | string): number {
  if (typeof value === 'number') return value;
  return /^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(value) ? Number(value) : Number.NaN;
}

/** A price the form fills in itself: to cents, or four places under a dollar. Never a float's tail. */
const asMoney = (price: number) => Math.round(price * (price >= 1 ? 100 : 10_000)) / (price >= 1 ? 100 : 10_000);

export function TradePlanCard({ symbols, defaultAccountSize, baseCurrency, defaultMaxPositionPct, crossCurrencyDefault, hasCapitalOnFile, openPositionsValue, soloMode = false, mine = NO_NAMES }: Props) {
  const sorted = useMemo(() => [...symbols].sort((a, b) => a.symbol.localeCompare(b.symbol)), [symbols]);
  // The reader's own names lead the list. Solo keeps them in this browser, so they are read after mount.
  const [ownNames, setOwnNames] = useState<readonly string[]>(mine);
  // The plan opens on the first of the reader's names, so the list and the plan agree.
  const [lead] = useState(() => {
    const held = new Set(mine.map((name) => name.toUpperCase()));
    return sorted.find((s) => held.has(s.symbol.toUpperCase())) ?? sorted[0];
  });
  const opened = useRef(false);
  useEffect(() => {
    if (!soloMode) {
      setOwnNames(mine);
      return;
    }
    const read = () => {
      const names = [...loadLocalHoldings(), ...loadLocalWatchlist()].map((item) => item.symbol);
      setOwnNames(names);
      // Only on the first read, before the reader can have picked anything.
      if (opened.current) return;
      opened.current = true;
      const held = new Set(names.map((name) => name.toUpperCase()));
      const first = sorted.find((s) => held.has(s.symbol.toUpperCase()));
      if (!first) return;
      setSymbol(first.symbol);
      entryEdited.current = false;
      setEntryPrice(baseCurrency.toUpperCase() !== 'USD' ? 0 : asMoney(first.close));
    };
    read();
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, read);
    window.addEventListener(WATCHLIST_CHANGED_EVENT, read);
    return () => {
      window.removeEventListener(PORTFOLIO_CHANGED_EVENT, read);
      window.removeEventListener(WATCHLIST_CHANGED_EVENT, read);
    };
  }, [soloMode, mine, sorted, baseCurrency]);
  const own = useMemo(() => new Set(ownNames.map((name) => name.toUpperCase())), [ownNames]);
  const yours = sorted.filter((s) => own.has(s.symbol.toUpperCase()));
  const others = sorted.filter((s) => !own.has(s.symbol.toUpperCase()));
  const listed = new Set(sorted.map((s) => s.symbol.toUpperCase()));
  const notScanned = [...own].filter((name) => !listed.has(name)).sort();
  const [symbol, setSymbol] = useState(lead?.symbol ?? '');
  const ctx = useMemo(() => sorted.find((s) => s.symbol === symbol), [sorted, symbol]);
  // Audit V4-039: any ticker can be planned, not only the scanned ones. A typed one Lyra does not
  // score has no price, liquidity or history here, so its entry starts blank and the plan says so.
  const [typed, setTyped] = useState('');
  const [typedSymbol, setTypedSymbol] = useState<string | null>(null);
  const planTyped = () => {
    const next = typed.trim().toUpperCase();
    if (!/^[A-Z0-9.\-]{1,12}$/.test(next)) return;
    setTyped('');
    if (listed.has(next)) {
      setTypedSymbol(null);
      onPickSymbol(sorted.find((s) => s.symbol.toUpperCase() === next)!.symbol);
      return;
    }
    setTypedSymbol(next);
    setSymbol(next);
    entryEdited.current = false;
    setEntryPrice(0);
    setStopPrice('');
    setTargetPrice('');
  };

  // The radar names are USD-quoted: for a reader whose base is not USD the entry starts blank, so a
  // US-dollar close is never sized as if it were their own currency.
  const [entryPrice, setEntryPrice] = useState<number | string>(baseCurrency.toUpperCase() !== 'USD' ? 0 : asMoney(lead?.close ?? 0));
  const [stopPrice, setStopPrice] = useState<number | string>('');
  const [targetPrice, setTargetPrice] = useState<number | string>('');
  const [accountSize, setAccountSize] = useState<number | string>(defaultAccountSize);
  const [riskPct, setRiskPct] = useState<number | string>(1);
  const [maxPositionPct, setMaxPositionPct] = useState<number | string>(defaultMaxPositionPct);
  const [wholeShares, setWholeShares] = useState(true);
  const [crossCurrency, setCrossCurrency] = useState(crossCurrencyDefault);
  const [copied, setCopied] = useState(false);
  const [activeCurrency, setActiveCurrency] = useState(baseCurrency);
  const [audRate, setAudRate] = useState<{ rate: number; session: string } | null>(null);
  const entryEdited = useRef(false);
  useEffect(() => {
    if (activeCurrency.toUpperCase() !== 'AUD') return;
    const controller = new AbortController();
    fetch('/api/portfolio/fx', { signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((body) => {
        if (!body || controller.signal.aborted) return;
        if (!(body.audPerUsd > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(body.rateSession)) return;
        const ageDays = (Date.now() - Date.parse(`${body.rateSession}T00:00:00Z`)) / 86_400_000;
        if (ageDays < 0 || ageDays > 7) return;
        setAudRate({ rate: body.audPerUsd, session: body.rateSession });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [activeCurrency]);
  useEffect(() => {
    if (entryEdited.current || !ctx?.close) return;
    const pricedInAud = ctx.symbol.toUpperCase().endsWith('.AX');
    if (pricedInAud && activeCurrency.toUpperCase() === 'AUD') setEntryPrice(asMoney(ctx.close));
    else if (!ctx.symbol.includes('.') && activeCurrency.toUpperCase() === 'AUD' && audRate) {
      setEntryPrice(asMoney(ctx.close * audRate.rate));
    }
  }, [activeCurrency, audRate, ctx]);
  const [capitalOnFile, setCapitalOnFile] = useState(hasCapitalOnFile);
  const [activeOpenPositionsValue, setActiveOpenPositionsValue] = useState(openPositionsValue);

  useEffect(() => {
    if (!soloMode) return;
    const refreshCapital = () => {
      const capital = loadOnboardingSummary()?.capital;
      if (
        typeof capital?.cashAvailable === 'number' &&
        capital.cashAvailable >= 0
      ) {
        setAccountSize(capital.cashAvailable);
        setCapitalOnFile(true);
      }
      if (
        typeof capital?.maxPositionSizePct === 'number' &&
        capital.maxPositionSizePct > 0
      ) {
        setMaxPositionPct(capital.maxPositionSizePct);
      }
      const currency = capital?.baseCurrency?.toUpperCase();
      if (currency) {
        setActiveCurrency(currency);
        setCrossCurrency(currency !== 'USD');
        if (currency !== 'USD') setEntryPrice(0);
      }
    };
    const refreshExposure = () => {
      const priceBySymbol = new Map(
        symbols.map((item) => [item.symbol, item.close]),
      );
      const localExposure = loadLocalHoldings().reduce(
        (sum, holding) =>
          sum +
          holding.quantity *
            (priceBySymbol.get(holding.symbol) || holding.averageBuyPrice),
        0,
      );
      setActiveOpenPositionsValue(
        localExposure > 0 ? localExposure : undefined,
      );
    };
    refreshCapital();
    refreshExposure();
    window.addEventListener(
      ONBOARDING_SUMMARY_CHANGED_EVENT,
      refreshCapital,
    );
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, refreshExposure);
    return () => {
      window.removeEventListener(
        ONBOARDING_SUMMARY_CHANGED_EVENT,
        refreshCapital,
      );
      window.removeEventListener(PORTFOLIO_CHANGED_EVENT, refreshExposure);
    };
  }, [soloMode, symbols]);

  const onPickSymbol = (next: string) => {
    setSymbol(next);
    entryEdited.current = false;
    const nextCtx = sorted.find((s) => s.symbol === next);
    if (nextCtx?.close) {
      const local = next.endsWith('.AX') && activeCurrency.toUpperCase() === 'AUD';
      const converted = !next.includes('.') && activeCurrency.toUpperCase() === 'AUD' && audRate;
      setEntryPrice(local ? asMoney(nextCtx.close) : converted ? asMoney(nextCtx.close * audRate.rate) : activeCurrency.toUpperCase() === 'USD' ? asMoney(nextCtx.close) : 0);
      setStopPrice('');
      setTargetPrice('');
    }
  };

  const plan = useMemo(
    () =>
      buildTradePlan({
        symbol: symbol || 'SYMBOL',
        entryPrice: planNumber(entryPrice) || 0,
        stopPrice: stopPrice === '' ? undefined : planNumber(stopPrice),
        targetPrice: targetPrice === '' ? undefined : planNumber(targetPrice),
        accountSize: planNumber(accountSize) || 0,
        riskPercentPerTrade: planNumber(riskPct) || 0,
        maxPositionPct: planNumber(maxPositionPct) || 20,
        wholeSharesOnly: wholeShares,
        crossCurrency,
        liquidity: ctx?.liquidity,
        lifecycleStage: ctx?.lifecycleStage,
        outcome: ctx?.outcome ?? null,
        provenance: ctx?.provenance,
        openPositionsValue: activeOpenPositionsValue,
        sameThemeValue: ctx?.sameThemeValue,
        themeLabel: ctx?.themeLabel,
      }),
    [symbol, entryPrice, stopPrice, targetPrice, accountSize, riskPct, maxPositionPct, wholeShares, crossCurrency, ctx, activeOpenPositionsValue],
  );

  const cur = (n: number | null) => (n === null ? '-' : formatCurrency(n, activeCurrency));
  // What is wrong with each box, said under it. No figure is worked out from a box that is wrong.
  const problems = planProblems({ entry: planNumber(entryPrice), stop: stopPrice === '' ? '' : planNumber(stopPrice), target: targetPrice === '' ? '' : planNumber(targetPrice), account: planNumber(accountSize), riskPct: planNumber(riskPct), maxPositionPct: planNumber(maxPositionPct) });
  // An entry box that is still empty is a box to fill, not a mistake: it gets the prompt, not the red line.
  const entryEmpty = entryPrice === '' || entryPrice === 0;
  if (entryEmpty) delete problems.entry;
  const problemCount = Object.keys(problems).length;
  const planReady = problemCount === 0 && !entryEmpty;
  const fieldCls = (problem?: string) => (problem ? `${inputCls} ${FIELD_INVALID_CLASS}` : inputCls);

  const copyTicket = async () => {
    try {
      await navigator.clipboard.writeText(renderTradePlanText(plan));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold text-ink">Plan a trade</h1>
        <p className="mt-1 text-xs text-ink-3">
          Sizing, cost, and expectancy for one name against your real capital. Research only - this is math from your own
          numbers, never a recommendation to place a trade.
        </p>
      </div>

      {activeCurrency.toUpperCase() !== 'USD' && (
        <div className="rounded-cell border border-blue-focus/40 bg-blue-tint/60 px-3 py-2 text-xs text-blue-info">
          {audRate && activeCurrency.toUpperCase() === 'AUD'
            ? `USD closes use ${audRate.rate} AUD per USD (Yahoo Finance, ${audRate.session}). The converted entry is editable.`
            : `Enter an entry price in ${activeCurrency}. No current exchange rate was available, so Lyra has not converted the close.`}
        </div>
      )}

      {!capitalOnFile && (
        <div className="rounded-cell border border-blue-focus/40 bg-blue-tint/60 px-3 py-2 text-xs text-blue-info">
          No account capital is on file, so this starts from a {formatCurrency(defaultAccountSize, activeCurrency)} example.
          Set your available cash in <Link href="/onboarding?beat=capital&only=1" className="underline">guided setup</Link> and the plan will size against your real balance.
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Inputs */}
        <div className="terminal-panel overflow-hidden rounded-panel">
          <div className="border-b border-line px-3 py-3 text-sm font-semibold text-ink">Your inputs</div>
          <div className="space-y-3 px-3 py-3">
            <div>
              <label className={labelCls} htmlFor="plan-symbol">Symbol</label>
              <select id="plan-symbol" className={inputCls} value={symbol} onChange={(e) => onPickSymbol(e.target.value)}>
                {typedSymbol && (
                  <optgroup label="Typed by you">
                    <option value={typedSymbol}>{typedSymbol} - not scored by Lyra</option>
                  </optgroup>
                )}
                {yours.length > 0 ? (
                  <>
                    <optgroup label="Your names">{yours.map(symbolOption)}</optgroup>
                    <optgroup label="Other names Lyra scans">{others.map(symbolOption)}</optgroup>
                  </>
                ) : (
                  sorted.map(symbolOption)
                )}
              </select>
              <div className="mt-2 flex gap-2">
                <label className="sr-only" htmlFor="plan-typed">Any other ticker</label>
                <input
                  id="plan-typed"
                  className={inputCls}
                  placeholder="Or type any ticker, e.g. BHP.AX"
                  autoCapitalize="characters"
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      planTyped();
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={planTyped}
                  className="mt-1 min-h-[44px] shrink-0 rounded-cell border border-line-strong px-3 text-sm font-medium text-ink-2 hover:text-ink"
                >
                  Plan it
                </button>
              </div>
              {typedSymbol && symbol === typedSymbol && (
                <p className={glossCls} data-unscored>
                  Lyra does not score {typedSymbol}, so there is no price, liquidity or history for it here. Type your own entry price; the size and cost math still works.
                </p>
              )}
              {notScanned.length > 0 && (
                <p className={glossCls} data-not-scanned>
                  {notScanned.join(', ')} {notScanned.length === 1 ? 'is' : 'are'} not in this list: Lyra does not scan {notScanned.length === 1 ? 'it' : 'them'}. Type {notScanned.length === 1 ? 'it' : 'one'} in the box above to plan from your own entry price.
                </p>
              )}
            </div>
            {/* Each input gets the full phone width; wider screens can place related inputs together. */}
            <div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3 md:gap-2">
                <div>
                  <label className={labelCls} htmlFor="plan-entry">
                    Price you would buy at ({activeCurrency})
                  </label>
                  <input id="plan-entry" type="text" inputMode="decimal" className={fieldCls(problems.entry)} value={entryEmpty && activeCurrency.toUpperCase() !== 'USD' ? '' : entryPrice} onChange={(e) => { entryEdited.current = true; setEntryPrice(e.target.value); }} {...fieldErrorProps('plan-entry-error', problems.entry)} />
                </div>
                <div>
                  <label className={labelCls} htmlFor="plan-stop">Price where you would get out (stop)</label>
                  <input id="plan-stop" type="text" inputMode="decimal" className={fieldCls(problems.stop)} placeholder="none" value={stopPrice} onChange={(e) => setStopPrice(e.target.value)} {...fieldErrorProps('plan-stop-error', problems.stop)} />
                </div>
                <div>
                  <label className={labelCls} htmlFor="plan-target">Price you hope to sell at (target)</label>
                  <input id="plan-target" type="text" inputMode="decimal" className={fieldCls(problems.target)} placeholder="none" value={targetPrice} onChange={(e) => setTargetPrice(e.target.value)} {...fieldErrorProps('plan-target-error', problems.target)} />
                </div>
              </div>
              <FieldError id="plan-entry-error" message={problems.entry} />
              <FieldError id="plan-stop-error" message={problems.stop} />
              <FieldError id="plan-target-error" message={problems.target} />
              <p className={glossCls}>Stop is the price below your entry where this plan ends at a loss. Target is the price above it where the plan ends at a gain. Both are optional.</p>
            </div>
            <div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3 md:gap-2">
                <div>
                  <label className={labelCls} htmlFor="plan-account">Money available ({activeCurrency})</label>
                  <input id="plan-account" type="text" inputMode="decimal" className={fieldCls(problems.account)} value={accountSize} onChange={(e) => setAccountSize(e.target.value)} {...fieldErrorProps('plan-account-error', problems.account)} />
                </div>
                <div>
                  <label className={labelCls} htmlFor="plan-risk">Account risk if stop is hit (%)</label>
                  <input id="plan-risk" type="text" inputMode="decimal" className={fieldCls(problems.riskPct)} value={riskPct} onChange={(e) => setRiskPct(e.target.value)} {...fieldErrorProps('plan-risk-error', problems.riskPct)} />
                </div>
                <div>
                  <label className={labelCls} htmlFor="plan-maxpos">Most in one name (%)</label>
                  <input id="plan-maxpos" type="text" inputMode="decimal" className={fieldCls(problems.maxPositionPct)} value={maxPositionPct} onChange={(e) => setMaxPositionPct(e.target.value)} {...fieldErrorProps('plan-maxpos-error', problems.maxPositionPct)} />
                </div>
              </div>
              <FieldError id="plan-account-error" message={problems.account} />
              <FieldError id="plan-risk-error" message={problems.riskPct} />
              <FieldError id="plan-maxpos-error" message={problems.maxPositionPct} />
              <p className={glossCls}>Risk % is the share of the account you would lose if the stop is hit. Max pos % is the most of the account one position may take.</p>
            </div>
            <div className="flex flex-wrap gap-4 pt-1">
              <label className={`flex items-center gap-2 text-xs text-ink-2 max-sm:min-h-[44px] ${TAP}`}>
                <input type="checkbox" checked={wholeShares} onChange={(e) => setWholeShares(e.target.checked)} />
                Whole shares only
              </label>
              <label className={`flex items-center gap-2 text-xs text-ink-2 max-sm:min-h-[44px] ${TAP}`}>
                <input type="checkbox" checked={crossCurrency} onChange={(e) => setCrossCurrency(e.target.checked)} />
                Cross-currency (FX cost)
              </label>
            </div>
          </div>
        </div>

        {/* Plan */}
        <div className="terminal-panel overflow-hidden rounded-panel">
          <div className="flex items-center justify-between border-b border-line px-3 py-3">
            <span>
              <span className="block text-sm font-semibold text-ink">Plan for {plan.symbol}</span>
              {/* Audit V4-040: what this card is - an example from the reader's own numbers, not an order. */}
              <span className="block text-xs text-ink-3">Example position size, from your numbers</span>
            </span>
            <button type="button" onClick={copyTicket} disabled={!planReady} className="min-h-[44px] rounded-cell border border-line-strong px-2 py-1 text-[11px] max-md:text-xs uppercase tracking-[0.12em] text-ink-2 hover:border-line-hair sm:min-h-0">
              {copied ? 'Copied' : 'Copy these numbers'}
            </button>
          </div>
          {planReady ? (
            <div className="space-y-2 px-3 py-3 font-mono text-sm tabular-nums text-ink">
            <p className="font-sans text-sm leading-relaxed text-ink-title" data-plan-summary>
              {plan.shares > 0
                ? `From ${cur(planNumber(entryPrice))} per share, this example sizes ${plan.shares} ${plan.shares === 1 ? 'share' : 'shares'} within your cash and risk limits.`
                : `At ${cur(planNumber(entryPrice))} per share, no whole-share position fits your cash and risk limits.`}
            </p>
            <Row label="Size" value={plan.shares > 0 ? `${plan.shares} ${plan.shares === 1 ? 'share' : 'shares'} = ${cur(plan.positionValue)} (${plan.positionPctOfAccount}% of account)` : 'below one whole share'} />
            <Row label="Risk budget" value={`${cur(plan.riskDollars)} (${plan.riskPercentPerTrade}%)`} />
            <p className="font-sans text-xs leading-relaxed text-ink-3" data-worked-example>
              With {cur(planNumber(accountSize) || 0)} and risk at {plan.riskPercentPerTrade}%, a stop being hit should cost no more than {cur(plan.riskDollars)}.
            </p>
            <Row label="Worst case (stop hit)" value={plan.worstCaseLossDollars !== null ? cur(plan.worstCaseLossDollars) : 'Add a stop to see this'} tone={plan.worstCaseLossDollars !== null ? 'danger' : undefined} muted={plan.worstCaseLossDollars === null} />
            <Row label="Reward-to-risk" value={plan.rMultipleToTarget !== null ? `${plan.rMultipleToTarget}:1 (break-even win ${plan.breakEvenWinRatePct}%)` : 'Add a stop and a target to see this'} muted={plan.rMultipleToTarget === null} />
            {plan.worstCaseLossDollars === null && (
              // Audit V4-042: the missing stop is a visible prompt with a starting point, not a grey dash.
              <div className="rounded-cell border border-accent-border/60 bg-accent-tint/60 px-3 py-2 font-sans" role="note">
                <p className="text-sm font-semibold text-ink-title">Add a stop to see your worst case</p>
                <p className="mt-0.5 text-xs text-ink-2">Without a stop, nothing here limits the loss. Type one above, or start from an example and change it.</p>
                <button
                  type="button"
                  onClick={() => setStopPrice(Math.round(planNumber(entryPrice) * 0.9 * 100) / 100)}
                  className="mt-2 inline-flex min-h-[44px] items-center rounded-cell border border-line-strong bg-panel px-3 text-sm font-medium text-ink sm:min-h-0 sm:py-1.5"
                >
                  Use an example stop, 10% below entry
                </button>
              </div>
            )}
            {plan.portfolioHeatPct !== null && (
              <Row
                label="Portfolio heat (after)"
                value={`${plan.portfolioHeatPct}% deployed${plan.themeExposurePct !== null ? ` · ${plan.themeExposurePct}% in theme` : ''}`}
                tone={plan.flags.includes('portfolio-heat-high') || plan.flags.includes('theme-concentration') ? 'warn' : undefined}
              />
            )}
            <div className="my-2 border-t border-line" />
            <Row label="Round-trip cost" value={`${cur(plan.cost.roundTripCost)} (${plan.cost.breakEvenMovePct}% to break even)`} tone={plan.cost.breakEvenMovePct > 2 ? 'warn' : undefined} />
            <Row label="  commission / fx / slip" value={`${cur(plan.cost.commission)} / ${cur(plan.cost.fx)} / ${cur(plan.cost.slippage)}`} muted />
            {plan.expectancy && (
              <>
                <div className="my-2 border-t border-line" />
                {plan.provenance === 'measured' ? (
                  <Row
                    label="Expectancy (measured)"
                    value={`${plan.expectancy.expectedValuePct}% gross · ${plan.expectancyNetPct}% net`}
                    tone={plan.expectancy.edge === 'negative' || (plan.expectancyNetPct ?? 0) <= 0 ? 'danger' : 'good'}
                  />
                ) : (
                  // A placeholder basis is not printed as a precise expected return.
                  <>
                    <Row label="Expectancy" value="Not enough history yet" muted />
                    <p className="text-right font-sans text-xs text-ink-3">
                      <Link prefetch={false} href="/track-record" className="inline-flex min-h-11 items-center text-blue-info underline underline-offset-2 sm:min-h-0">
                        See how past signals turned out
                      </Link>
                    </p>
                  </>
                )}
              </>
            )}
            </div>
          ) : (
            <div className="px-3 py-6 text-center">
              {problemCount === 0 ? (
                <>
                  <p className="text-sm font-semibold text-ink-title">
                    Enter a positive {activeCurrency} entry price
                  </p>
                  <p className="mt-1 text-xs text-ink-3">
                    Lyra will calculate the size, costs, and risk only after the
                    currency-adjusted input is complete.
                  </p>
                </>
              ) : (
                <>
                  <p className="text-sm font-semibold text-ink-title">
                    {problemCount === 1 ? 'One box needs fixing' : `${problemCount} boxes need fixing`}
                  </p>
                  <p className="mt-1 text-xs text-ink-3">
                    Each one says what to type underneath it. The size, costs and risk appear here as soon
                    as they are fixed. Nothing is worked out from a figure that is wrong.
                  </p>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {planReady && plan.flags.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {plan.flags.map((f) => (
            <span key={f} className={`rounded border px-2 py-1 text-[11px] max-md:text-xs font-medium ${toneClass[FLAG_META[f].tone]}`}>
              {FLAG_META[f].label}
            </span>
          ))}
        </div>
      )}

      {planReady && plan.notes.length > 0 && (
        <ul className="space-y-1 rounded-cell border border-line bg-panel px-3 py-3 text-xs text-ink-2">
          {plan.notes.map((n, i) => (
            <li key={i} className="flex gap-2">
              <span className="text-ink-3">-</span>
              <span>{n}</span>
            </li>
          ))}
        </ul>
      )}

      <p className="border-t border-line pt-3 text-[11px] max-md:text-xs uppercase tracking-[0.14em] text-ink-3">
        Deterministic sizing and cost math - research only, not financial advice
      </p>
    </div>
  );
}

const symbolOption = (s: PlanSymbolContext) => (
  <option key={s.symbol} value={s.symbol}>
    {s.symbol}
    {s.name ? ` - ${s.name}` : ''}
  </option>
);

function Row({ label, value, tone, muted }: { label: string; value: string; tone?: 'danger' | 'good' | 'warn'; muted?: boolean }) {
  const valueColor =
    tone === 'danger' ? 'text-negative-soft' : tone === 'good' ? 'text-positive' : tone === 'warn' ? 'text-accent' : muted ? 'text-ink-3' : 'text-ink';
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-[11px] max-md:text-xs uppercase tracking-[0.12em] text-ink-3">{label}</span>
      <span className={`text-right ${valueColor}`}>{value}</span>
    </div>
  );
}
