'use client';
import { TAP, TAP_INLINE } from '@/lib/tap';
import { ChevronDown, ChevronRight, Search } from 'lucide-react';
import { Action, GroupLabel, HeadlineFigure, ListCard, Tag } from '@/components/ScreenKit';
import { OpeningRow, PageHeader, Sheet, TextField } from '@/components/ScreenKitForms';
import { TickerLogo } from '@/components/TickerLogo';
import { companyLine } from '@/lib/group-names';
import { normaliseSymbol, tradeCurrency } from '@/lib/symbols';
import { barPriceAsOf } from '@/lib/price-as-of';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { buildTradePlan, MAX_PORTFOLIO_HEAT_PCT, renderTradePlanText, type TradePlan, type TradePlanFlag } from '@/lib/edge/trade-plan';
import type { ExpectancyInput } from '@/lib/edge/expectancy';
import { planProblems } from '@/components/forms/checks';
import { CurrencyNotSet } from '@/components/CurrencyNotSet';
import { formatCurrency, formatNumber } from '@/lib/format';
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
  group?: string;
  lastUpdated?: string;
  /** The exchange day of the newest price bar, and whether its session has closed. They date the price; lastUpdated can be when it was read. */
  priceDay?: string | null;
  priceFinal?: boolean;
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
  emptyWhy?: string | null;
  onlySamples?: boolean;
  defaultAccountSize: number;
  /** The currency the reader saved; null when none is saved. Never assumed to be US dollars. */
  baseCurrency: string | null;
  defaultMaxPositionPct: number;
  crossCurrencyDefault: boolean;
  hasCapitalOnFile: boolean;
  /** Total value already deployed in open positions - enables the portfolio-heat guard. Undefined when unknown. */
  openPositionsValue?: number;
  soloMode?: boolean;
}

// Priority is visual only. The engine still owns the flags, cost and sizing.
const WARNINGS: Record<TradePlanFlag, string> = {
  'capital-too-small': 'No share fits your limits',
  'exceeds-account': 'This would need borrowed money',
  'stop-missing': 'No stop set. Nothing here limits the loss.',
  'negative-expectancy': 'Past signals lost money on average',
  'cost-exceeds-edge': 'Costs outweigh the average gain',
  // The engine measures the book (what it counts plus this plan) against the account, so the words say what
  // it counts: in Solo, the holdings saved in this browser. Signed in, see warning() below.
  'portfolio-heat-high': `Over ${MAX_PORTFOLIO_HEAT_PCT}% invested, counting what you hold`,
  'theme-concentration': 'A large share would be in one theme',
  'illiquid-for-size': 'This name can be hard to trade at the stated price',
  'wide-stop': 'A wide stop puts more at risk per share',
  'lottery-tier': 'This company is still at the concept stage',
  'cost-drag-high': 'Buying and selling would cost over 2%',
  'over-concentration': 'Held to your limit for one name',
};
const NO_NAMES: readonly string[] = [];

/** Reward to risk, or the half it still needs. A target at or under the entry is no target for a buy. */
function rewardToRisk(plan: TradePlan): string {
  if (plan.rMultipleToTarget !== null) return `${plan.rMultipleToTarget} to 1`;
  const stop = plan.stopPrice !== null;
  const target = plan.targetPrice !== null && plan.targetPrice > plan.entryPrice;
  if (!stop && !target) return 'Add a stop and a target';
  return stop ? 'Add a target' : 'Add a stop';
}

function planNumber(value: number | string): number {
  if (typeof value === 'number') return value;
  return /^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(value) ? Number(value) : Number.NaN;
}

/** A price the form fills in itself: to cents, or four places under a dollar. Never a float's tail. */
const asMoney = (price: number) => Math.round(price * (price >= 1 ? 100 : 10_000)) / (price >= 1 ? 100 : 10_000);

export function TradePlanCard({ symbols, emptyWhy, onlySamples, defaultAccountSize, baseCurrency, defaultMaxPositionPct, crossCurrencyDefault, hasCapitalOnFile, openPositionsValue, soloMode = false, mine = NO_NAMES }: Props) {
  const sorted = useMemo(() => [...symbols].sort((a, b) => a.symbol.localeCompare(b.symbol)), [symbols]);
  // The reader's own names lead the list. Solo keeps them in this browser, so they are read after mount.
  const [ownNames, setOwnNames] = useState<readonly string[]>(mine);
  const [choosing, setChoosing] = useState(symbols.length !== 1);
  const [limits, setLimits] = useState(false);
  const [typed, setTyped] = useState('');
  const [symbol, setSymbol] = useState(symbols.length === 1 ? symbols[0].symbol : '');
  const ctx = sorted.find((item) => item.symbol === symbol);
  useEffect(() => {
    if (!soloMode) {
      setOwnNames(mine);
      return;
    }
    const read = () => {
      const names = [...loadLocalHoldings(), ...loadLocalWatchlist()].map((item) => item.symbol);
      setOwnNames(names);
    };
    read();
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, read);
    window.addEventListener(WATCHLIST_CHANGED_EVENT, read);
    return () => {
      window.removeEventListener(PORTFOLIO_CHANGED_EVENT, read);
      window.removeEventListener(WATCHLIST_CHANGED_EVENT, read);
    };
  }, [soloMode, mine]);
  const own = useMemo(() => new Set(ownNames.map((name) => name.toUpperCase())), [ownNames]);
  const yours = sorted.filter((s) => own.has(s.symbol.toUpperCase()));
  const others = sorted.filter((s) => !own.has(s.symbol.toUpperCase()));
  const listed = new Set(sorted.map((s) => s.symbol.toUpperCase()));
  const notScanned = [...own].filter((name) => !listed.has(name)).sort();
  const [manualPrice, setManualPrice] = useState<string | null>(null);
  const [stopPrice, setStopPrice] = useState<number | string>('');
  const [targetPrice, setTargetPrice] = useState<number | string>('');
  const [accountSize, setAccountSize] = useState<number | string>(defaultAccountSize);
  const [riskPct, setRiskPct] = useState<number | string>(1);
  const [maxPositionPct, setMaxPositionPct] = useState<number | string>(defaultMaxPositionPct);
  const [wholeShares, setWholeShares] = useState(true);
  const [crossCurrency, setCrossCurrency] = useState(crossCurrencyDefault);
  const [copied, setCopied] = useState(false);
  const [savedCurrency, setSavedCurrency] = useState(baseCurrency);
  // With none saved, money is in the currency the chosen company is priced in; with no company chosen yet, it has none.
  const listedIn = symbol ? tradeCurrency(symbol) : '';
  const activeCurrency = savedCurrency ?? (listedIn === 'unknown' ? '' : listedIn);
  const [audRate, setAudRate] = useState<{ rate: number; session: string } | null>(null);
  useEffect(() => {
    if (activeCurrency.toUpperCase() !== 'AUD') return;
    const controller = new AbortController();
    fetch('/api/portfolio/fx', { signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((body) => {
        if (!body || controller.signal.aborted) return;
        if (!Number.isFinite(body.audPerUsd) || !(body.audPerUsd > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(body.rateSession)) return;
        const ageDays = (Date.now() - Date.parse(`${body.rateSession}T00:00:00Z`)) / 86_400_000;
        if (!Number.isFinite(ageDays) || ageDays < 0 || ageDays > 7) return;
        setAudRate({ rate: body.audPerUsd, session: body.rateSession });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [activeCurrency]);
  // An edited entry is never replaced by a late rate. A close in a different currency never
  // becomes the account price unless this reader has the corresponding dated conversion.
  const localCurrency = tradeCurrency(symbol);
  const sameCurrency = localCurrency === activeCurrency.toUpperCase();
  const converts = localCurrency === 'USD' && !symbol.includes('.') && activeCurrency.toUpperCase() === 'AUD';
  const initialPrice = !ctx ? '' : sameCurrency ? asMoney(ctx.close) : converts && audRate ? asMoney(ctx.close * audRate.rate) : '';
  const entryPrice = manualPrice ?? initialPrice;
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
        setSavedCurrency(currency);
        setCrossCurrency(currency !== 'USD');
        setManualPrice(null);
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
    if (next !== symbol) {
      setSymbol(next);
      setManualPrice(null);
      setStopPrice('');
      setTargetPrice('');
      setCopied(false);
    }
    setTyped('');
    setChoosing(false);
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

  const unit = activeCurrency ? ` (${activeCurrency})` : '';
  const cur = (n: number | null) => (n === null ? '-' : activeCurrency ? formatCurrency(n, activeCurrency) : formatNumber(n));
  // What is wrong with each box, said under it. No figure is worked out from a box that is wrong.
  const problems = planProblems({ entry: planNumber(entryPrice), stop: stopPrice === '' ? '' : planNumber(stopPrice), target: targetPrice === '' ? '' : planNumber(targetPrice), account: planNumber(accountSize), riskPct: planNumber(riskPct), maxPositionPct: planNumber(maxPositionPct) });
  // An entry box that is still empty is a box to fill, not a mistake: it gets the prompt, not the red line.
  const entryEmpty = entryPrice === '' || entryPrice === 0;
  if (entryEmpty) delete problems.entry;
  const problemCount = Object.keys(problems).length;
  const planReady = problemCount === 0 && !entryEmpty;

  const copyTicket = async () => {
    try {
      await navigator.clipboard.writeText(renderTradePlanText(plan));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  // On this device with no currency saved: say so rather than plan in one that was never chosen.
  const setup = soloMode && !savedCurrency ? (
    <CurrencyNotSet leftOut="Your cash is left out of the plan until then." />
  ) : !capitalOnFile && (
    <p className="rounded-panel bg-blue-tint px-[16px] py-[10px] text-sub text-ink-2">
      No account capital is on file, so this starts from a {activeCurrency ? formatCurrency(defaultAccountSize, activeCurrency) : formatNumber(defaultAccountSize)} example. Add your cash in{' '}
      <Link href="/onboarding?beat=capital&only=1" className={`font-medium text-blue-info underline underline-offset-2 ${TAP_INLINE}`}>guided setup</Link>.
    </p>
  );
  const how = (
    <details className="text-xs leading-relaxed text-ink-3">
      <summary className="min-h-11 cursor-pointer list-none py-2 [&::-webkit-details-marker]:hidden">
        Sums from your numbers · Research, not advice · <span className="text-blue-info underline underline-offset-2">How it works</span>
      </summary>
      <div className="space-y-2">
        <p>Stop is the price below your entry where this plan ends at a loss. Target is the price above it where the plan ends at a gain. Both are optional.</p>
        <p>Risk % is the share of the account you would lose if the stop is hit. Max pos % is the most of the account one position may take.</p>
        <p>This is an example position size, from your numbers. Copying it never places an order. Costs and the price you actually get can differ.</p>
      </div>
    </details>
  );

  if (choosing) {
    const query = typed.trim().toUpperCase();
    const ticker = normaliseSymbol(query);
    const matches = (item: PlanSymbolContext) =>
      item.symbol.toUpperCase().includes(query) || item.name?.toUpperCase().includes(query) || item.symbol.toUpperCase() === ticker;
    const ownResults = yours.filter(matches);
    const remaining = others.filter(matches);
    const exact = sorted.find((item) => item.symbol.toUpperCase() === ticker || item.name?.toUpperCase() === query);
    const results = [...ownResults, ...remaining];
    const valid = !/\s/.test(query) && /^[A-Z0-9][A-Z0-9.-]{0,11}$/.test(ticker);
    const choose = () => {
      if (!query) return;
      if (exact) onPickSymbol(exact.symbol);
      else if (valid) onPickSymbol(ticker);
      else if (results.length === 1) onPickSymbol(results[0].symbol);
    };
    const row = (item: PlanSymbolContext) => (
      <li key={item.symbol} className="border-b border-line last:border-0">
        <button type="button" onClick={() => onPickSymbol(item.symbol)} className="flex min-h-[52px] w-full items-center gap-[12px] py-2 text-left hover:bg-well">
          <TickerLogo symbol={item.symbol} companyName={item.name} size={36} drawn />
          <span className="min-w-0 flex-1 break-words">
            <b className="block text-body font-semibold">{item.symbol}</b>
            <span className="block text-xs text-ink-3">{companyLine(item.name, item.group)}</span>
          </span>
          <ChevronRight aria-hidden size={16} className="shrink-0 text-ink-3" />
        </button>
      </li>
    );
    return (
      <div className="mx-auto max-w-2xl space-y-3 pb-28 text-ink xl:pb-6">
        <div className="flex items-center justify-between gap-2">
          <PageHeader title="Plan a trade" sub="Sizing from your own numbers" backHref="/" />
          {onlySamples && <Tag kind="caution">Sample</Tag>}
        </div>
        <div className="flex items-center gap-2">
          <label className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 rounded-control border border-line-strong bg-panel px-[12px] focus-within:border-blue focus-within:ring-4 focus-within:ring-blue-tint">
            <Search aria-hidden size={18} className="shrink-0 text-ink-3" />
            <span className="sr-only">Ticker or company</span>
            <input
              className="min-h-[44px] w-full min-w-0 bg-transparent text-body text-ink outline-none"
              placeholder="Ticker or company"
              autoCapitalize="characters"
              autoComplete="off"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); choose(); } }}
            />
          </label>
          {query && !exact && valid && (
            <Action quiet onClick={choose} className="min-h-[44px]">Plan it</Action>
          )}
        </div>
        {emptyWhy && <p role="status" data-plan-empty className="rounded-panel bg-blue-tint p-3 text-sub text-ink-2">{emptyWhy}</p>}
        {ownResults.length > 0 && (
          <>
            <GroupLabel>Your names</GroupLabel>
            <ListCard label="Your names">{ownResults.map(row)}</ListCard>
          </>
        )}
        {remaining.length > 0 && (
          ownResults.length > 0 && !query ? (
            <ListCard label="Other names Lyra scans">
              <OpeningRow name="Other names Lyra scans" second={`${remaining.length} ${remaining.length === 1 ? 'name' : 'names'}`}>
                <ul>{remaining.map(row)}</ul>
              </OpeningRow>
            </ListCard>
          ) : <ListCard label="Scanned names">{remaining.map(row)}</ListCard>
        )}
        {query && !results.length && <p className="text-sub text-ink-3">{valid ? `Use your own price for ${ticker}.` : 'Enter a ticker of up to 12 letters, digits, dots or dashes.'}</p>}
        {!query && notScanned.length > 0 && (
          <p className="break-words text-xs text-ink-3" data-not-scanned>
            {notScanned.join(', ')} {notScanned.length === 1 ? 'is' : 'are'} not in this list: Lyra does not scan {notScanned.length === 1 ? 'it' : 'them'}. Type {notScanned.length === 1 ? 'it' : 'one'} in the box above to plan from your own entry price.
          </p>
        )}
        {setup}
        {how}
      </div>
    );
  }

  const mark = barPriceAsOf({ stamp: ctx?.lastUpdated, symbol, priceDay: ctx?.priceDay, priceFinal: ctx?.priceFinal });
  const flags = (Object.keys(WARNINGS) as TradePlanFlag[]).filter((flag) => plan.flags.includes(flag));
  const [first, ...rest] = flags;
  const warning = (flag: TradePlanFlag) => flag === 'over-concentration'
    ? `Held to your ${maxPositionPct}% limit`
    // Signed in, what the page counts today is the practice account's positions, not the reader's holdings.
    : flag === 'portfolio-heat-high' && !soloMode
      ? `Over ${MAX_PORTFOLIO_HEAT_PCT}% invested, counting your practice account`
      : WARNINGS[flag];
  const limitsInvalid = Boolean(problems.account || problems.riskPct || problems.maxPositionPct);
  const fits = planReady && plan.shares > 0;
  const shareCount = `${plan.shares} ${plan.shares === 1 ? 'share' : 'shares'}`;
  const stopLoss = plan.worstCaseLossDollars;
  const buttonLabel = `Your limits, ${limitsInvalid ? 'needs attention' : `${cur(planNumber(accountSize))} account, ${riskPct}% at risk, ${maxPositionPct}% in one name`}`;

  return (
    <div className="mx-auto max-w-2xl space-y-3 pb-28 text-ink lg:max-w-5xl xl:pb-6">
      <PageHeader title="Plan a trade" sub="Sizing from your own numbers" onBack={() => setChoosing(true)} />
      <div className="grid gap-3 lg:grid-cols-2 lg:items-start">
        <div className="min-w-0 space-y-3">
          <button
            type="button"
            aria-label={`Change ticker, currently ${symbol}`}
            onClick={() => setChoosing(true)}
            className="terminal-panel flex min-h-[52px] w-full items-center gap-[12px] rounded-panel px-[16px] py-[12px] text-left"
          >
            <TickerLogo symbol={symbol} companyName={ctx?.name} drawn size={36} />
            <span className="min-w-0 flex-1 break-words">
              <b className="block text-body font-semibold">{symbol}</b>
              <span className="block text-xs text-ink-3">{ctx ? companyLine(ctx.name, ctx.group) : 'Typed by you · not in this scan'}</span>
            </span>
            {ctx && (
              <span className="max-w-[45%] break-words text-right">
                <b className="block font-mono text-sub tabular-nums">{localCurrency === 'unknown' ? formatNumber(ctx.close, 2) : formatCurrency(ctx.close, localCurrency)}</b>
                <span className={`block text-xs ${mark?.stale ? 'text-accent' : 'text-ink-3'}`}>{mark?.label ?? 'scan price'}{mark?.stale ? ' - stale' : ''}</span>
              </span>
            )}
            <ChevronRight aria-hidden size={16} className="shrink-0 text-ink-3" />
          </button>
          <div className="grid grid-cols-1 gap-3">
            <TextField compact label={`Price you would buy at${unit}`} inputMode="decimal" value={entryEmpty ? '' : String(entryPrice)} placeholder={`Type a price${activeCurrency ? ` in ${activeCurrency}` : ''}`} onChange={setManualPrice} error={problems.entry} />
            {!ctx && <p className="text-xs text-ink-3" data-unscored>Lyra does not score {symbol} here. Enter your own price. Liquidity and past results are unavailable.</p>}
            {ctx && !sameCurrency && (
              <p className="text-xs text-ink-2">
                {converts && audRate
                  ? `USD closes use ${audRate.rate} AUD per USD (Yahoo Finance, ${audRate.session}). The converted entry is editable.`
                  : `Enter an entry price${activeCurrency ? ` in ${activeCurrency}` : ''}. No current exchange rate was available, so Lyra has not converted the close.`}
              </p>
            )}
            <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
              <TextField compact label="Get out at (stop)" inputMode="decimal" value={String(stopPrice)} placeholder="Optional" onChange={setStopPrice} error={problems.stop} />
              <TextField compact label="Hope to sell at" inputMode="decimal" value={String(targetPrice)} placeholder="Optional" onChange={setTargetPrice} error={problems.target} />
            </div>
          </div>
          {setup}
        </div>
        <div className="min-w-0 space-y-3">
          {!planReady ? (
            <p className="rounded-panel bg-well p-3 text-sub text-ink-2">
              {problemCount === 0 ? `Enter a positive ${activeCurrency ? `${activeCurrency} ` : ''}entry price` : problemCount === 1 ? 'One box needs fixing' : `${problemCount} boxes need fixing`}
            </p>
          ) : !fits ? (
            <div role="note" className="rounded-panel bg-accent-tint p-[16px] text-sub">
              <p className="text-body font-semibold">{wholeShares ? 'No whole share fits.' : 'No share fits.'}</p>
              <p>At {cur(planNumber(entryPrice))} a share, {wholeShares ? 'one share' : 'this'} is past your limits.</p>
              <p>{wholeShares ? 'Raise a limit, or allow part shares.' : 'Raise a limit.'}</p>
            </div>
          ) : (
            <>
              {first === 'stop-missing' && (
                <div role="note" className="rounded-panel bg-accent-tint px-[16px] pt-[12px]">
                  <p className="text-sub font-semibold">{WARNINGS[first]}</p>
                  <button type="button" onClick={() => setStopPrice(asMoney(planNumber(entryPrice) * 0.9))} className="min-h-11 text-left text-sub font-medium text-blue-info underline underline-offset-2">
                    Use an example stop, 10% below entry
                  </button>
                </div>
              )}
              <section aria-label={`Plan for ${symbol}`} className="terminal-panel rounded-panel p-[16px]">
                <HeadlineFigure label="Example size" value={shareCount} note={`${cur(plan.positionValue)} of your ${cur(planNumber(accountSize))}`} />
                {first && first !== 'stop-missing' && <div className="mt-2"><Tag kind="caution">{warning(first)}</Tag></div>}
              </section>
              <ListCard label="Plan figures">
                <li className="border-b border-line">
                  <Row label="If the stop is hit" value={stopLoss === null ? 'Add a stop' : `-${cur(stopLoss)}`} loss={stopLoss !== null} />
                  {stopLoss !== null && <p className="-mt-2 pb-2 text-right text-xs text-ink-3">{(100 * stopLoss / planNumber(accountSize)).toFixed(1)}% of the account</p>}
                </li>
                <li className="border-b border-line">
                  <Row label="Reward to risk" value={rewardToRisk(plan)} />
                </li>
                <li className="border-b border-line">
                  <details className="group">
                    <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-2 text-sub [&::-webkit-details-marker]:hidden">
                      <b className="font-semibold">Cost to buy and sell</b>
                      <span className="ml-auto min-w-0 break-words text-right tabular-nums">{cur(plan.cost.roundTripCost)}</span>
                      <ChevronDown aria-hidden className="shrink-0 text-ink-3 group-open:rotate-180" size={16} />
                    </summary>
                    <Row label="Brokerage" value={cur(plan.cost.commission)} />
                    <Row label="Currency" value={cur(plan.cost.fx)} />
                    <Row label="Price slip" value={cur(plan.cost.slippage)} />
                    <Row label="Move to break even" value={`${plan.cost.breakEvenMovePct}%`} />
                  </details>
                </li>
                <OpeningRow name="More" second={`${rest.length ? `${rest.length} more warning${rest.length === 1 ? '' : 's'} · ` : ''}Across your book · average result`}>
                  <div className="divide-y divide-line">
                    {rest.map((flag) => <p key={flag} className="py-2 font-medium text-accent">{warning(flag)}</p>)}
                    <Row label="Size" value={`${shareCount} = ${cur(plan.positionValue)} (${plan.positionPctOfAccount}% of account)`} />
                    <Row label="Risk budget" value={`${cur(plan.riskDollars)} (${plan.riskPercentPerTrade}%)`} />
                    <p className="py-2 text-xs text-ink-3" data-worked-example>With {cur(planNumber(accountSize))} and risk at {plan.riskPercentPerTrade}%, the risk budget is {cur(plan.riskDollars)} before costs.</p>
                    {plan.breakEvenWinRatePct !== null && <Row label="Wins to break even" value={`${plan.breakEvenWinRatePct}%`} />}
                    {plan.portfolioHeatPct !== null && <Row label="Across your book, after" value={`${plan.portfolioHeatPct}% invested`} />}
                    {plan.themeExposurePct !== null && <Row label="In this theme" value={`${plan.themeExposurePct}%`} />}
                    {plan.expectancy && plan.provenance === 'measured' ? (
                      <Row label="Average result per trade" value={`${plan.expectancy.expectedValuePct}% gross · ${plan.expectancyNetPct}% net`} />
                    ) : (
                      <div>
                        <Row label="Average result per trade" value="Not enough history yet" />
                        <Link prefetch={false} href="/track-record" className="inline-flex min-h-11 items-center text-blue-info underline underline-offset-2">See how past signals turned out</Link>
                      </div>
                    )}
                    {plan.notes.map((note) => <p key={note} className="py-2 text-xs text-ink-3">{note}</p>)}
                  </div>
                </OpeningRow>
              </ListCard>
            </>
          )}
          <button
            type="button"
            className="terminal-panel flex min-h-[52px] w-full items-center justify-between gap-2 rounded-panel px-[16px] py-[10px] text-left"
            onClick={() => setLimits(true)}
            aria-label={buttonLabel}
            aria-haspopup="dialog"
          >
            <span>
              <b className="block text-body font-semibold">Your limits</b>
              <span className={`block text-xs ${limitsInvalid ? 'text-negative-soft' : 'text-ink-3'}`}>
                {limitsInvalid ? 'Fix your limits to see a size' : `${cur(planNumber(accountSize))} account · ${riskPct}% at risk · ${maxPositionPct}% in one name`}
              </span>
            </span>
            <ChevronRight aria-hidden size={16} className="shrink-0 text-ink-3" />
          </button>
          {(fits || problemCount > 0) && <Action wide disabled={!fits} onClick={copyTicket}>{copied ? 'Copied' : 'Copy these numbers'}</Action>}
          {how}
        </div>
      </div>
      <Sheet open={limits} title="Your limits" onClose={() => setLimits(false)}>
        <div className="grid grid-cols-1 gap-3">
          <TextField compact label={`Money available${unit}`} inputMode="decimal" value={String(accountSize)} onChange={setAccountSize} error={problems.account} />
          <TextField compact label="At risk if the stop is hit (%)" inputMode="decimal" value={String(riskPct)} onChange={setRiskPct} error={problems.riskPct} />
          <TextField compact label="Most in one name (%)" inputMode="decimal" value={String(maxPositionPct)} onChange={setMaxPositionPct} error={problems.maxPositionPct} />
          <div className="divide-y divide-line text-body text-ink">
            <label className={`flex min-h-[52px] items-center justify-between gap-2 ${TAP}`}>
              Whole shares only
              <input type="checkbox" className="h-5 w-5 accent-blue" checked={wholeShares} onChange={(e) => setWholeShares(e.target.checked)} />
            </label>
            <label className={`flex min-h-[52px] items-center justify-between gap-2 ${TAP}`}>
              Count currency cost
              <input type="checkbox" className="h-5 w-5 accent-blue" checked={crossCurrency} onChange={(e) => setCrossCurrency(e.target.checked)} />
            </label>
          </div>
          <Action wide onClick={() => setLimits(false)} disabled={limitsInvalid}>Done</Action>
        </div>
      </Sheet>
    </div>
  );
}

function Row({ label, value, loss = false }: { label: string; value: string; loss?: boolean }) {
  return (
    <div className="flex min-h-[48px] items-center justify-between gap-3 py-2 text-sub">
      <span className="min-w-0 font-semibold text-ink">{label}</span>
      <span className={`min-w-0 break-words text-right tabular-nums ${loss ? 'text-negative-soft' : 'text-ink-2'}`}>{value}</span>
    </div>
  );
}
