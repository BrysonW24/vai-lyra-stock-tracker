'use client';
import { HandsOver } from '@/components/HandsOver';
import { ChevronRight, Search } from 'lucide-react';
import { Action, GroupLabel, HeadlineFigure, ListCard, Notice, PlainRow, SourceLine, Tag } from '@/components/ScreenKit';
import { OpeningRow, PageHeader, Sheet, SwitchRow, TextField } from '@/components/ScreenKitForms';
import { PlanLine, RangeBar, SpanDashes } from '@/components/ScreenKitPlan';
import { TryWithPretendMoney } from '@/components/practice/TryWithPretendMoney';
import { Sentences } from '@/components/Sentences';
import { TickerLogo } from '@/components/TickerLogo';
import { LocalTime } from '@/components/LocalTime';
import { usePlanQuote } from '@/components/plan/use-plan-quote';
import { companyLine } from '@/lib/group-names';
import { changesMoney, normaliseSymbol, tradeCurrency } from '@/lib/symbols';
import { barPriceAsOf, sourceTimeWords } from '@/lib/price-as-of';
import { takePlanFigures } from '@/lib/hand-over';
import { howItWorks } from '@/lib/how-it-works-links';
import { oneNameLimit } from '@/lib/size-limit';
import { CGT_SOURCE_LINES, anniversaryOf, cgtRuleLines } from '@/lib/cgt';
import { dayInWords, localDayIso } from '@/lib/local-day';
import { dayWords } from '@/lib/track-record';
import { tradeCheckHref } from '@/lib/trade-check';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { buildTradePlan, MAX_PORTFOLIO_HEAT_PCT, renderTradePlanText, type TradePlan, type TradePlanFlag } from '@/lib/edge/trade-plan';
import type { ExpectancyInput } from '@/lib/edge/expectancy';
import { historyShort, historyWords, type SignalHistory } from '@/lib/outcomes';
import { planProblems } from '@/components/forms/checks';
import { CURRENCY_SETUP_HREF } from '@/components/CurrencyNotSet';
import { formatCurrency, formatNumber, formatWholeCurrency } from '@/lib/format';
import { loadLocalWatchlist, WATCHLIST_CHANGED_EVENT } from '@/lib/local-watchlist';
import {
  loadLocalHoldings,
  PORTFOLIO_CHANGED_EVENT,
  type LocalHolding,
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
 * All math is the pure `buildTradePlan`, run live in the browser. Only the price of a name outside the scan is asked for.
 *
 * Laid out as mockups/desk-plan-check-v3b.html (the founder, 24 Dec 2026: "approved"): the plan is a picture
 * first. Its prices sit on one line with the loss and the gain shaded, this name's share of the account is a
 * bar against the reader's limit, and the tax date is a short line. The figures a picture replaced are one
 * tap down, in More. The start and the states with no size are as mockups/desk-plan.html. The account is the whole account, cash plus what the reader
 * holds (20 Dec ruling): with money on file it starts there and the plan only spends the cash; with
 * none it starts from an example amount, says so, and counts only this plan.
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
  /** How past setups of this name's status turned out. Missing for a name Lyra has not scored. */
  history?: SignalHistory;
  /** Human label for the name's theme/cohort (drives the concentration guard note). */
  themeLabel?: string;
  /** Money already held in the SAME theme as this name, excluding it. */
  sameThemeValue?: number;
}

interface Props {
  /** Names the reader holds or watches (account mode; Solo reads its own from this browser). */
  mine?: readonly string[];
  symbols: PlanSymbolContext[];
  emptyWhy?: string | null;
  onlySamples?: boolean;
  /** The whole account: the cash on file plus what is held, or the example amount when no cash is on file. */
  defaultAccountSize: number;
  /** The currency the reader saved; null when none is saved. Never assumed to be US dollars. */
  baseCurrency: string | null;
  defaultMaxPositionPct: number;
  hasCapitalOnFile: boolean;
  /** Cash is saved but its currency is not, so the plan uses the example amount. */
  cashWithoutCurrency?: boolean;
  /** What the reader holds, in the account's currency (account mode). Undefined when it cannot be valued; Solo reads its own. */
  heldValue?: number;
  /** Holdings Lyra could not value in the account's currency (account mode). With any, none is counted. */
  unvaluedHoldings?: number;
  /** What is held of each name, in the account's currency (account mode), from a book valued in full. Solo reads its own. */
  heldByName?: Readonly<Record<string, number>>;
  /** The names the reader holds (account mode; Solo reads its own): a sale of one is checked on Portfolio. */
  heldNames?: readonly string[];
  /** "Other names Lyra scans", opened one tap deeper from the start as its own list. */
  allNames?: boolean;
  /** The reader's money, limits and holdings are kept on this device: Solo, and a visitor on Look around. */
  soloMode?: boolean;
}

/** The engine's flags, and the one the check before the trade adds: this name over the limit once what is held counts. */
type PlanWarning = TradePlanFlag | 'held-over-limit';

// Priority is visual only. The engine still owns the flags, cost and sizing.
const WARNINGS: Record<TradePlanFlag, string> = {
  'capital-too-small': 'No share fits your limits',
  'exceeds-account': 'This would need borrowed money',
  'stop-missing': 'No stop set. Nothing here limits the loss.',
  'negative-expectancy': 'Past signals lost money on average',
  'cost-exceeds-edge': 'Costs outweigh the average gain',
  // The engine measures the whole book (the reader's own holdings plus this plan) against the whole account,
  // signed in or in Solo, so the words say so. The practice account is never counted.
  'portfolio-heat-high': `Over ${MAX_PORTFOLIO_HEAT_PCT}% invested, counting what you hold`,
  'theme-concentration': 'A large share would be in one theme',
  'illiquid-for-size': 'This name can be hard to trade at the stated price',
  'wide-stop': 'A wide stop puts more at risk per share',
  'lottery-tier': 'This company is still at the concept stage',
  'cost-drag-high': 'Buying and selling would cost over 2%',
  'over-concentration': 'Held to your limit for one name',
  'cash-limited': 'Held to your cash',
};
/** Most serious first. With what is already held, a name over the limit outranks a plan that was only held to it. */
const WARNING_ORDER: PlanWarning[] = (Object.keys(WARNINGS) as TradePlanFlag[]).flatMap((flag): PlanWarning[] => (flag === 'over-concentration' ? ['held-over-limit', flag] : [flag]));
const NO_NAMES: readonly string[] = [];
/** The source line where no price is shown: the start, and a ticker Lyra has no price for. */
const SUMS = 'Sums from your numbers, never a recommendation';
/** The size bar runs from nought to twice the reader's limit, so the limit is always its middle. */
const LIMIT_AT = 0.5;
const ALL_NAMES_HREF = '/plan?names=all';

/** Reward to risk after costs, or the half it still needs. A target at or under the entry is no target for a buy. */
function rewardToRisk(plan: TradePlan): string {
  // One decimal, as drawn ("2.1 to 1"); a whole ratio stays whole ("2 to 1").
  if (plan.rMultipleToTarget !== null) return `${Number(plan.rMultipleToTarget.toFixed(1))} to 1`;
  const stop = plan.stopPrice !== null;
  const target = plan.targetPrice !== null && plan.targetPrice > plan.entryPrice;
  if (!stop && !target) return 'Add a stop and a target';
  if (stop && target) return 'Costs use up the target';
  return stop ? 'Add a target' : 'Add a stop';
}

function planNumber(value: number | string): number {
  if (typeof value === 'number') return value;
  return /^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(value) ? Number(value) : Number.NaN;
}

/** A price the form fills in itself: to cents, or four places under a dollar. Never a float's tail. */
const asMoney = (price: number) => Math.round(price * (price >= 1 ? 100 : 10_000)) / (price >= 1 ? 100 : 10_000);

export interface PlanSizeCheck {
  /** This name's share of the account now, and once the planned shares are bought. */
  beforePct: number;
  afterPct: number;
  /** Over the reader's most in one name, counting what they already hold. */
  over: boolean;
}

/**
 * The size half of the check before a trade. The plan's own limit holds this purchase to a share of the
 * account; this counts the shares of the same name already held as well. Null when what is held, or the
 * account, is not known: then no share is shown rather than one that leaves holdings out.
 */
export function planSizeCheck({ positionValue, heldOfName, account, limitPct }: { positionValue: number; heldOfName: number | undefined; account: number; limitPct: number }): PlanSizeCheck | null {
  if (heldOfName === undefined || !Number.isFinite(heldOfName) || heldOfName < 0) return null;
  if (!Number.isFinite(account) || !(account > 0) || !Number.isFinite(positionValue) || !(positionValue > 0)) return null;
  const beforePct = (heldOfName / account) * 100;
  const afterPct = ((heldOfName + positionValue) / account) * 100;
  // To a tenth, as it is shown: 10.04% is not called over a 10% limit beside a figure that reads 10.0%.
  return { beforePct, afterPct, over: Math.round(afterPct * 10) > Math.round(limitPct * 10) };
}

/**
 * What the reader holds on this device, in the account's currency: the scan's close, else the saved
 * buy price, at the dated rate for the other currency. Undefined when one holding cannot be valued in
 * it: then none is counted rather than part of the book.
 */
export function heldIn(currency: string, holdings: readonly LocalHolding[], closeOf: (symbol: string) => number | undefined, audPerUsd: number | null): { value: number | undefined; unvalued: number; byName: Map<string, number> } {
  let sum = 0;
  let unvalued = 0;
  const byName = new Map<string, number>();
  for (const holding of holdings) {
    const value = holding.quantity * (closeOf(holding.symbol) || holding.averageBuyPrice);
    const from = tradeCurrency(holding.symbol);
    // A holding saved with no known cost is kept at a price of 0. With no close either it comes to 0, which is a
    // value nobody has: it is left out and counted as one that could not be valued, never added as worth nothing.
    const inCurrency = !Number.isFinite(value) || !(value > 0)
      ? null
      : from === currency
        ? value
        : from === 'USD' && currency === 'AUD' && audPerUsd
          ? value * audPerUsd
          : from === 'AUD' && currency === 'USD' && audPerUsd
            ? value / audPerUsd
            : null;
    if (inCurrency === null) unvalued += 1;
    else {
      sum += inCurrency;
      const name = holding.symbol.toUpperCase();
      byName.set(name, (byName.get(name) ?? 0) + inCurrency);
    }
  }
  // One holding that cannot be valued leaves the book's worth unknown: then none is counted, not part of it.
  return { value: unvalued > 0 ? undefined : Math.round(sum * 100) / 100, unvalued, byName };
}

export function TradePlanCard({ symbols, emptyWhy, onlySamples, defaultAccountSize, baseCurrency, defaultMaxPositionPct, hasCapitalOnFile, cashWithoutCurrency = false, heldValue, unvaluedHoldings = 0, heldByName, heldNames = NO_NAMES, allNames = false, soloMode = false, mine = NO_NAMES }: Props) {
  const sorted = useMemo(() => [...symbols].sort((a, b) => a.symbol.localeCompare(b.symbol)), [symbols]);
  // The reader's own names lead the list. Solo keeps them in this browser, so they are read after mount.
  const [ownNames, setOwnNames] = useState<readonly string[]>(mine);
  const [choosing, setChoosing] = useState(symbols.length !== 1);
  const [limits, setLimits] = useState(false);
  const [typed, setTyped] = useState('');
  const [picked, setPicked] = useState(symbols.length === 1 ? symbols[0].symbol : '');
  // A name the scan has no price for is looked up, as its own page does.
  const { quote, why: noPriceWhy, reading, retry } = usePlanQuote(picked && !sorted.some((item) => item.symbol === picked) ? picked : null, !soloMode);
  // The listing that was priced is the one planned: a typed "CBA" is CBA.AX, in Australian dollars.
  const symbol = quote?.symbol ?? picked;
  const ctx = sorted.find((item) => item.symbol === symbol);
  const lookedUp = ctx ? null : quote;
  const lastPrice = ctx?.close ?? lookedUp?.price ?? null;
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
  // The account box holds what the reader typed; until then it follows the cash and holdings on file.
  const [typedAccount, setTypedAccount] = useState<string | null>(null);
  const [riskPct, setRiskPct] = useState<number | string>(1);
  const [maxPositionPct, setMaxPositionPct] = useState<number | string>(defaultMaxPositionPct);
  const [wholeShares, setWholeShares] = useState(true);
  // The reader's own answer to "Count currency cost". Until they give one it follows the share.
  const [costChoice, setCostChoice] = useState<boolean | null>(null);
  const [copied, setCopied] = useState(false);
  // The reader's day, read after the page loads: the server's clock can be on the day before or after.
  const [today, setToday] = useState<string | null>(null);
  useEffect(() => setToday(localDayIso(new Date())), []);
  const [savedCurrency, setSavedCurrency] = useState(baseCurrency);
  // Solo: the cash saved in this browser (only once its currency is saved too) and the holdings kept here.
  const [soloCash, setSoloCash] = useState<number | null>(null);
  const [soloCashNoCurrency, setSoloCashNoCurrency] = useState(false);
  const [localHeld, setLocalHeld] = useState<readonly LocalHolding[]>([]);
  // With none saved, money is in the currency the chosen company is priced in; with no company chosen yet, it has none.
  // A bare "CBA" is only known to be Australian once it is looked up, so until then its currency is not known.
  const listingKnown = ctx !== undefined || lookedUp !== null || symbol.includes('.');
  const localCurrency = listingKnown ? tradeCurrency(symbol, lookedUp?.currency) : 'unknown';
  const listedIn = symbol ? localCurrency : '';
  const activeCurrency = savedCurrency ?? (listedIn === 'unknown' ? '' : listedIn);
  const base = activeCurrency.toUpperCase();
  // With no currency saved, the plan is in the share's own money and none is changed.
  const paysToChange = !symbol || !savedCurrency ? false : changesMoney(lookedUp?.currency ?? localCurrency, base);
  const crossCurrency = costChoice ?? paysToChange ?? false;
  const costNotKnown = costChoice === null && paysToChange === null && !reading;
  const holdsAud = localHeld.some((holding) => tradeCurrency(holding.symbol) === 'AUD');
  // The dated rate converts US prices into an AUD account and ASX prices into a USD one, and Solo holdings between the two.
  const needsRate = base === 'AUD' || (base === 'USD' && (localCurrency === 'AUD' || (soloMode && holdsAud)));
  const [audRate, setAudRate] = useState<{ rate: number; session: string } | null>(null);
  useEffect(() => {
    if (!needsRate) return;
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
  }, [needsRate]);
  // An edited entry is never replaced by a late rate. A close in a different currency never
  // becomes the account price unless this reader has the corresponding dated conversion.
  const sameCurrency = localCurrency === base;
  const fromUsd = localCurrency === 'USD' && base === 'AUD';
  const converts = fromUsd || (localCurrency === 'AUD' && base === 'USD');
  const initialPrice = lastPrice === null ? '' : sameCurrency ? asMoney(lastPrice) : converts && audRate ? asMoney(fromUsd ? lastPrice * audRate.rate : lastPrice / audRate.rate) : '';
  const entryPrice = manualPrice ?? initialPrice;

  useEffect(() => {
    if (!soloMode) return;
    const refreshCapital = () => {
      const capital = loadOnboardingSummary()?.capital;
      const currency = capital?.baseCurrency?.toUpperCase();
      // $0 saved is no cash on file, as an account takes it: the plan uses the example and says so.
      const cash = typeof capital?.cashAvailable === 'number' && capital.cashAvailable > 0 ? capital.cashAvailable : null;
      // Cash with no saved currency is in no currency yet: the plan keeps the example until it is set.
      setSoloCash(cash !== null && currency ? cash : null);
      setSoloCashNoCurrency(cash !== null && !currency);
      const limit = oneNameLimit(capital?.maxPositionSizePct);
      if (limit.own) setMaxPositionPct(limit.pct);
      if (currency) {
        setSavedCurrency(currency);
        setManualPrice(null);
      }
    };
    const refreshHoldings = () => setLocalHeld(loadLocalHoldings());
    refreshCapital();
    refreshHoldings();
    window.addEventListener(
      ONBOARDING_SUMMARY_CHANGED_EVENT,
      refreshCapital,
    );
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, refreshHoldings);
    return () => {
      window.removeEventListener(
        ONBOARDING_SUMMARY_CHANGED_EVENT,
        refreshCapital,
      );
      window.removeEventListener(PORTFOLIO_CHANGED_EVENT, refreshHoldings);
    };
  }, [soloMode]);

  const closeOf = useMemo(() => {
    const closes = new Map(symbols.map((item) => [item.symbol, item.close]));
    return (name: string) => closes.get(name);
  }, [symbols]);
  const soloBook = useMemo(() => (base ? heldIn(base, localHeld, closeOf, audRate?.rate ?? null) : undefined), [base, localHeld, closeOf, audRate]);
  const soloHeld = soloBook?.value;
  const capitalOnFile = soloMode ? soloCash !== null : hasCapitalOnFile;
  const cashNoCurrency = soloMode ? soloCashNoCurrency : cashWithoutCurrency;
  const held = soloMode ? soloHeld : heldValue;
  // With the example amount only this plan is counted, never the reader's holdings against it, so there is no
  // book to call over-invested.
  const countedHeld = capitalOnFile ? held : undefined;
  const unvalued = soloMode ? (soloBook?.unvalued ?? 0) : unvaluedHoldings;
  const leftOut = capitalOnFile && unvalued > 0 ? `Your holdings are left out: ${unvalued === 1 ? 'one' : unvalued} could not be valued.` : undefined;
  const autoAccount = soloMode && soloCash !== null ? Math.round((soloCash + (soloHeld ?? 0)) * 100) / 100 : defaultAccountSize;
  const accountSize: number | string = typedAccount ?? autoAccount;
  const exampleInUse = !capitalOnFile && typedAccount === null;

  // "Take this to a trade plan" on the position size calculator hands over the figures typed there. The account and
  // risk fill their boxes now. The entry and stop wait for the first company chosen, since the calculator has none.
  const [handedPrices, setHandedPrices] = useState<{ entry: number; stop?: number } | null>(null);
  const askedFigures = useRef(false);
  useEffect(() => {
    if (askedFigures.current) return;
    askedFigures.current = true;
    const { account, riskPct: risk, prices } = takePlanFigures();
    if (account) setTypedAccount(String(account));
    if (risk) setRiskPct(risk);
    if (prices) setHandedPrices(prices);
  }, []);
  // A name outside the scan has no known currency until its price is read.
  const companyKnown = picked !== '' && !reading;
  useEffect(() => {
    if (!handedPrices || !companyKnown) return;
    setHandedPrices(null);
    // The calculator's prices have no currency and these boxes are in the account's. For a share priced in another
    // one, 160 could mean either, so the plan keeps its own converted price.
    if (!sameCurrency) return;
    // Both boxes or neither: a stop set for the calculator's entry says nothing about one typed here while a price was read.
    if (manualPrice !== null || stopPrice !== '') return;
    setManualPrice(String(handedPrices.entry));
    if (handedPrices.stop) setStopPrice(String(handedPrices.stop));
  }, [handedPrices, companyKnown, sameCurrency, manualPrice, stopPrice]);

  const onPickSymbol = (next: string) => {
    if (next !== symbol) {
      setPicked(next);
      setManualPrice(null);
      setStopPrice('');
      setTargetPrice('');
      setCopied(false);
    } else if (lastPrice === null) {
      // Choosing a name again after its price could not be read asks again.
      retry();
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
        maxPositionPct: oneNameLimit(planNumber(maxPositionPct)).pct,
        wholeSharesOnly: wholeShares,
        crossCurrency,
        liquidity: ctx?.liquidity,
        lifecycleStage: ctx?.lifecycleStage,
        outcome: ctx?.outcome ?? null,
        provenance: ctx?.provenance,
        openPositionsValue: countedHeld,
        sameThemeValue: capitalOnFile ? ctx?.sameThemeValue : 0,
        themeLabel: ctx?.themeLabel,
      }),
    [symbol, entryPrice, stopPrice, targetPrice, accountSize, riskPct, maxPositionPct, wholeShares, crossCurrency, ctx, countedHeld, capitalOnFile],
  );

  const cur = (n: number | null) => (n === null ? '-' : activeCurrency ? formatCurrency(n, activeCurrency) : formatNumber(n));
  const whole = (n: number) => (activeCurrency ? formatWholeCurrency(n, activeCurrency) : formatNumber(n, 0));
  // With no currency saved and none known for the share, no sign is guessed: the words say whose currency the figure is in.
  const inWhich = activeCurrency ? '' : " in this share's currency";
  // What is wrong with each box, said under it. No figure is worked out from a box that is wrong.
  const problems = planProblems({ entry: planNumber(entryPrice), stop: stopPrice === '' ? '' : planNumber(stopPrice), target: targetPrice === '' ? '' : planNumber(targetPrice), account: planNumber(accountSize), riskPct: planNumber(riskPct), maxPositionPct: planNumber(maxPositionPct) });
  // The account counts what is held, so it is never less than that.
  if (!problems.account && countedHeld && countedHeld > 0 && Math.round(planNumber(accountSize) * 100) < Math.round(countedHeld * 100)) {
    problems.account = `Enter at least ${cur(countedHeld)}, what you already hold.`;
  }
  // An entry box that is still empty is a box to fill, not a mistake: it gets the prompt, not the red line.
  const entryEmpty = entryPrice === '' || entryPrice === 0;
  if (entryEmpty) delete problems.entry;
  const problemCount = Object.keys(problems).length;
  const planReady = problemCount === 0 && !entryEmpty;

  const copyTicket = async () => {
    try {
      await navigator.clipboard.writeText(renderTradePlanText(plan, ctx?.history && historyWords(ctx.history)));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const header = (title: string, sub: string, back: { backHref?: string; onBack?: () => void }) => (
    <div className="flex items-center justify-between gap-2">
      <PageHeader title={title} sub={sub} {...back} />
      {onlySamples && <Tag kind="caution">Sample</Tag>}
    </div>
  );

  if (choosing) {
    const query = typed.trim().toUpperCase();
    const ticker = normaliseSymbol(query);
    const matches = (item: PlanSymbolContext) =>
      item.symbol.toUpperCase().includes(query) || item.name?.toUpperCase().includes(query) || item.symbol.toUpperCase() === ticker;
    const ownResults = allNames ? [] : yours.filter(matches);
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
    const names = (count: number) => `${count} ${count === 1 ? 'name' : 'names'}`;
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
        {allNames
          ? header('Other names Lyra scans', names(others.length), { backHref: '/plan' })
          : header('Plan a trade', 'Sizing from your own numbers', { backHref: '/' })}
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
        {!symbol && results.length > 0 && <p className="text-sub text-ink-2">Choose a company first, then its plan opens.</p>}
        {ownResults.length > 0 && (
          <>
            <GroupLabel>Your names</GroupLabel>
            <ListCard label="Your names">{ownResults.map(row)}</ListCard>
          </>
        )}
        {remaining.length > 0 && (
          ownResults.length > 0 && !query ? (
            // As drawn: one row that opens the rest one tap deeper, not a list opened in place.
            <ListCard label="Other names Lyra scans">
              <PlainRow name="Other names Lyra scans" second={names(remaining.length)} href={ALL_NAMES_HREF} chevron />
            </ListCard>
          ) : <ListCard label={allNames ? 'Other names Lyra scans' : 'Scanned names'}>{remaining.map(row)}</ListCard>
        )}
        {query && !results.length && <p className="text-sub text-ink-3">{valid ? `Use your own price for ${ticker}.` : 'Enter a ticker of up to 12 letters, digits, dots or dashes.'}</p>}
        {!query && !allNames && notScanned.length > 0 && (
          <p className="break-words text-xs text-ink-3" data-not-scanned>
            {notScanned.join(', ')} {notScanned.length === 1 ? 'is' : 'are'} not in this list: Lyra does not scan {notScanned.length === 1 ? 'it' : 'them'}. Type {notScanned.length === 1 ? 'it' : 'one'} in the box above to plan from your own entry price.
          </p>
        )}
        <SourceLine source={SUMS} href={howItWorks('plan')} />
      </div>
    );
  }

  const stamp = lookedUp
    ? { stamp: lookedUp.asOf, symbol, priceDay: lookedUp.sessionDate, priceFinal: true }
    : { stamp: ctx?.lastUpdated, symbol, priceDay: ctx?.priceDay, priceFinal: ctx?.priceFinal };
  const mark = barPriceAsOf(stamp);
  // A close is named once, in the source line ("Fri close"), as drawn. Words sit under the price only when they
  // add to that: an open session's time, a price with no day, or a close that is stale.
  // A looked-up price says its own time, as the name's page does.
  // A scanned name's time while its session is open is when Lyra read it, never the price's own.
  const readMark = ctx?.priceFinal === false ? 'read at ' : '';
  const priceWords = lookedUp
    ? lookedUp.sessionDate ? `Close, ${dayInWords(lookedUp.sessionDate)}` : lookedUp.asOf ? <LocalTime iso={lookedUp.asOf} /> : 'Price date unavailable'
    : !mark ? 'scan price' : mark.label.startsWith('close, ') ? (mark.stale ? 'last close' : null) : `${readMark}${mark.label}`;
  const priceTime = ctx ? sourceTimeWords(stamp) : null;
  const source = ctx ? `Prices: Yahoo Finance${priceTime ? `, ${readMark}${priceTime}` : ''}` : lookedUp ? `Prices: ${lookedUp.source}` : SUMS;
  const rateTime = audRate ? sourceTimeWords({ symbol: 'AUDUSD=X', priceDay: audRate.session, priceFinal: true }) : null;
  // The check before the trade. Size: this name in the account, counting what is already held of it. With the
  // example amount no holding is counted, as everywhere on this page, and the row says the account is an
  // example; with a book that cannot be valued in full, it is not known.
  const nameKey = symbol.toUpperCase();
  const holdsName = (soloMode ? localHeld.map((holding) => holding.symbol) : heldNames).some((name) => name.toUpperCase() === nameKey);
  // An account size the reader typed, with no cash saved: the row says "your account", so what is held of the
  // name counts here too. On this device its worth is known; for an account it is only worked out once cash is
  // in setup, so a held name is then not known rather than counted as nothing.
  const heldTyped = !holdsName ? 0 : soloMode ? soloBook?.byName.get(nameKey) : undefined;
  const heldOfName = exampleInUse
    ? 0
    : !capitalOnFile
      ? heldTyped
      : held === undefined ? undefined : soloMode ? (soloBook?.byName.get(nameKey) ?? 0) : (heldByName?.[nameKey] ?? 0);
  const sizeCheck = planSizeCheck({ positionValue: plan.positionValue, heldOfName, account: planNumber(accountSize), limitPct: oneNameLimit(planNumber(maxPositionPct)).pct });
  const sizeNotKnown = !capitalOnFile && !soloMode ? 'Needs your cash in setup' : 'Could not be valued';
  const flags = WARNING_ORDER.filter((flag) => (flag === 'held-over-limit' ? sizeCheck?.over === true : plan.flags.includes(flag)));
  const [first, ...rest] = flags;
  const warning = (flag: PlanWarning) => flag === 'over-concentration'
    ? `Held to your ${maxPositionPct}% limit`
    : flag === 'held-over-limit'
      ? `Over your ${maxPositionPct}% limit`
      : WARNINGS[flag];
  const limitsInvalid = Boolean(problems.account || problems.riskPct || problems.maxPositionPct);
  const fits = planReady && plan.shares > 0;
  const shareCount = `${plan.shares} ${plan.shares === 1 ? 'share' : 'shares'}`;
  const stopLoss = plan.worstCaseLossDollars;
  const stopSet = plan.stopPrice !== null;
  // The book's figures are the reader's own only with money on file; the example counts this plan alone.
  const showBook = capitalOnFile && plan.portfolioHeatPct !== null;
  const showTheme = capitalOnFile && plan.themeExposurePct !== null;
  const moreWords = [rest.length ? `${rest.length} more warning${rest.length === 1 ? '' : 's'}` : null, showBook ? 'Costs and your book' : ctx?.history ? 'Costs and past setups' : 'Costs and the average result']
    .filter(Boolean)
    .join(' · ');
  // The plan as a picture: the engine's own prices and figures, placed on one line.
  const priced = (price: number | null) => (price === null ? null : { price, text: cur(price) });
  const gain = plan.gainAtTargetDollars;
  const lossText = stopLoss === null ? undefined : `-${cur(stopLoss)}`;
  const gainText = gain === null ? undefined : `${gain < 0 ? '-' : '+'}${cur(Math.abs(gain))}`;
  const costsAt = plan.costsCoveredPrice;
  // The plan's levels in the share's own currency, which a pretend trade keeps them in. Left out when there is no rate back.
  const ownLevel = (price: number | null) =>
    price === null ? undefined : sameCurrency ? price : converts && audRate ? Number((price / audRate.rate).toFixed(price / audRate.rate < 1 ? 4 : 2)) : undefined;
  const lineWords = [
    stopSet ? `Stop ${cur(plan.stopPrice)}` : null,
    `buy ${cur(plan.entryPrice)}`,
    gain !== null ? `target ${cur(plan.targetPrice)}` : null,
  ].filter(Boolean).join(', ');
  const sideWords = [lossText ? `If the stop is hit ${lossText}` : null, gainText ? `at the target ${gainText}` : null].filter(Boolean).join(', ');
  const planLineLabel = `${lineWords.charAt(0).toUpperCase()}${lineWords.slice(1)}.${sideWords ? ` ${sideWords}.` : ''}`;
  // The size as a bar: what is held of this name, then this trade, against the limit at the middle.
  const limitPct = oneNameLimit(planNumber(maxPositionPct)).pct;
  const onTrack = (pct: number) => pct / (limitPct / LIMIT_AT);
  const sizeWords = !sizeCheck ? 'Not known' : sizeCheck.beforePct > 0 ? `${sizeCheck.beforePct.toFixed(1)}% to ${sizeCheck.afterPct.toFixed(1)}%` : `${sizeCheck.afterPct.toFixed(1)}%`;
  const sizeLabel = `${symbol} in ${exampleInUse ? 'the example' : 'your'} account`;
  const taxDay = today ? dayWords(anniversaryOf(today)) : null;
  const accountWords = `${whole(planNumber(accountSize))}${exampleInUse ? ' example' : ''} account${inWhich}`;
  const limitWords = `${accountWords} · ${riskPct}% at risk · ${maxPositionPct}% in one name`;
  const buttonLabel = `Your limits, ${limitsInvalid ? 'needs attention' : limitWords.replaceAll(' · ', ', ')}`;
  const measured = plan.expectancy && plan.provenance === 'measured' ? `${plan.expectancy.expectedValuePct}% gross · ${plan.expectancyNetPct}% net` : null;
  const percent = <span aria-hidden className="pr-3 text-sub text-ink-3">%</span>;
  const currencyCostWords = base === 'AUD' ? 'For a US share bought in AUD' : base === 'USD' ? 'For an ASX share bought in USD' : 'For a share in another currency';
  const entryHint = lastPrice === null
    ? noPriceWhy ?? undefined
    : !sameCurrency && !(converts && audRate)
      ? `Enter a buy price in ${activeCurrency || 'your currency'}: no exchange rate was available.`
      : undefined;

  return (
    <div className="mx-auto max-w-2xl space-y-3 pb-28 text-ink lg:max-w-5xl xl:pb-6">
      {header('Plan a trade', 'Sizing from your own numbers', { onBack: () => setChoosing(true) })}
      <div className="grid gap-3 lg:grid-cols-2 lg:items-start">
        <div className="min-w-0 space-y-3">
          <button
            type="button"
            aria-label={`Change ticker, currently ${symbol}`}
            onClick={() => setChoosing(true)}
            className="terminal-panel flex min-h-[52px] w-full items-center gap-[12px] rounded-panel px-[16px] py-[12px] text-left"
          >
            <TickerLogo symbol={symbol} companyName={ctx?.name} drawn size={36} />
            {/* No min-w-0: the name is never narrower than its longest word, so it wraps between words and the
                price column gives way first. */}
            <span className="flex-1 break-words">
              <b className="block text-body font-semibold">{symbol}</b>
              {ctx
                ? <span className="block text-xs text-ink-3">{companyLine(ctx.name, ctx.group)}</span>
                : <span className="block text-xs text-ink-3" data-unscored>Typed by you · not in Lyra&apos;s scan</span>}
            </span>
            {lastPrice !== null && (
              <span className="max-w-[45%] text-right">
                <b className="block font-mono text-sub tabular-nums">{localCurrency === 'unknown' ? `${formatNumber(lastPrice, 2)}${lookedUp ? ` ${lookedUp.currency}` : ''}` : formatCurrency(lastPrice, localCurrency)}</b>
                {priceWords && <span className="block text-xs text-ink-3">{priceWords}</span>}
                {/* On its own line, so "stale" never widens the price column. */}
                {mark?.stale && <span className="block text-xs text-accent">stale</span>}
              </span>
            )}
            <ChevronRight aria-hidden size={16} className="shrink-0 text-ink-3" />
          </button>
          <div className="grid grid-cols-1 gap-3">
            <TextField compact label="Price you would buy at" inputMode="decimal" value={entryEmpty ? '' : String(entryPrice)} placeholder={`Type a price${activeCurrency ? ` in ${activeCurrency}` : ''}`} onChange={setManualPrice} hint={entryHint} error={problems.entry} />
            <div className="grid grid-cols-1 items-end gap-3 min-[360px]:grid-cols-2">
              <TextField compact label="Get out at (stop)" inputMode="decimal" value={String(stopPrice)} placeholder="Optional" onChange={setStopPrice} error={problems.stop} />
              <TextField compact label="Hope to sell at" inputMode="decimal" value={String(targetPrice)} placeholder="Optional" onChange={setTargetPrice} error={problems.target} />
            </div>
          </div>
          {exampleInUse && (
            // As CurrencyNotSet: the notice, then where to change it.
            <div className="space-y-2">
              <Notice headline={cashNoCurrency ? 'Set your currency to size against your cash.' : 'Add your cash to size against it.'} lines={[`Lyra is using an example ${whole(defaultAccountSize)}${inWhich}.`]} />
              <Link href={CURRENCY_SETUP_HREF} className="inline-block py-[calc((44px-1lh)/2)] text-sub text-blue-info underline underline-offset-2 hover:text-ink">
                Your money, in setup
              </Link>
            </div>
          )}
        </div>
        <div className="min-w-0 space-y-3">
          {!planReady ? (
            <p className="rounded-panel bg-well p-3 text-sub text-ink-2">
              {problemCount === 0 ? `Enter a positive ${activeCurrency ? `${activeCurrency} ` : ''}entry price` : problemCount === 1 ? 'One box needs fixing' : `${problemCount} boxes need fixing`}
            </p>
          ) : !fits && plan.flags.includes('cash-limited') ? (
            <Notice
              kind="caution"
              headline={wholeShares ? 'Your cash buys less than one share.' : 'Your cash buys less than 0.01 of a share.'}
              lines={[wholeShares ? 'Add cash, or allow part shares.' : 'Add cash.']}
            />
          ) : !fits && plan.oneShareLossDollars !== null ? (
            <Notice
              kind="caution"
              headline={wholeShares ? 'No whole share fits.' : 'No share fits.'}
              lines={wholeShares
                ? [`One share would lose ${cur(plan.oneShareLossDollars)} at the stop, costs included.`, `Your limit is ${cur(plan.riskDollars)}.`]
                : [`Buying and selling costs at least ${cur(plan.cost.roundTripCost)}.`, `Your limit is ${cur(plan.riskDollars)}.`]}
            />
          ) : !fits ? (
            <Notice
              kind="caution"
              headline={wholeShares ? 'No whole share fits.' : 'No share fits.'}
              lines={[`At ${cur(planNumber(entryPrice))} a share, ${wholeShares ? 'one share' : 'this'} is past your limits.`, wholeShares ? 'Raise a limit, or allow part shares.' : 'Raise a limit.']}
            />
          ) : (
            <>
              {first === 'stop-missing' && <Notice kind="caution" headline="No stop set." lines={['Nothing here limits the loss.']} />}
              <section aria-label={`Plan for ${symbol}`} className="terminal-panel rounded-panel p-[16px]">
                <HeadlineFigure label="Example size" value={shareCount} note={`${cur(plan.positionValue)} of your ${whole(planNumber(accountSize))}`} />
                {first && first !== 'stop-missing' && <div className="mt-2"><Tag kind="caution">{warning(first)}</Tag></div>}
              </section>
              <ListCard label="Plan figures">
                <li className="border-b border-line">
                  <Row label="Reward to risk" value={rewardToRisk(plan)} />
                  <div className="pb-[12px]">
                    <PlanLine
                      buy={{ price: plan.entryPrice, text: cur(plan.entryPrice) }}
                      stop={priced(plan.stopPrice)}
                      target={gain === null ? null : priced(plan.targetPrice)}
                      costs={costsAt === null ? null : { price: costsAt, text: `Costs covered: ${cur(costsAt)}` }}
                      loss={lossText}
                      gain={gainText}
                      gainIsLoss={gain !== null && gain < 0}
                      label={planLineLabel}
                    />
                  </div>
                </li>
                {/* The figures the picture replaced, one tap down: the loss as a share of the account, the cost in its parts, the book, the average result. */}
                <OpeningRow name="More" second={`${moreWords.charAt(0).toUpperCase()}${moreWords.slice(1)}`}>
                  <div className="divide-y divide-line">
                    {rest.map((flag) => <p key={flag} className="py-2 font-medium text-accent">{warning(flag)}</p>)}
                    {stopLoss !== null && <Row label="If the stop is hit" value={`-${cur(stopLoss)}`} sub={`${(100 * stopLoss / planNumber(accountSize)).toFixed(1)}% of the account`} loss />}
                    <Row label="Cost to buy and sell" value={cur(plan.cost.roundTripCost)} />
                    <Row label="Brokerage" value={cur(plan.cost.commission)} />
                    <Row label="Currency" value={cur(plan.cost.fx)} />
                    <Row label="Price slip" value={cur(plan.cost.slippage)} />
                    {showBook && <Row label="Invested across your book, after" value={`${plan.portfolioHeatPct}%`} />}
                    {showTheme && <Row label="In this theme" value={`${plan.themeExposurePct}%`} />}
                    <Link prefetch={false} href="/track-record" className="flex min-h-[48px] items-center gap-3 py-2 text-sub">
                      <span className="min-w-0 flex-1">
                        <b className="block font-semibold text-ink">{ctx?.history ? 'Separate past setups' : 'Average result per trade'}</b>
                        <span className="block text-xs text-ink-3">{ctx?.history ? 'After costs, 20 days on' : 'Measured from past signals'}</span>
                      </span>
                      <span className="min-w-0 break-words text-right tabular-nums text-ink-2">{measured ?? historyShort(ctx?.history)}</span>
                      <ChevronRight aria-hidden size={16} className="shrink-0 text-ink-3" />
                    </Link>
                    {holdsName && (
                      <HandsOver to="trade-check" symbol={symbol} className="block">
                        <Link prefetch={false} href={tradeCheckHref('sell')} className="flex min-h-[48px] items-center gap-3 py-2 text-sub">
                          <span className="min-w-0 flex-1">
                            <Sentences headline="Selling instead?" headlineClassName="text-ink" facts={[`Check a sale of ${symbol} on Portfolio`]} />
                          </span>
                          <ChevronRight aria-hidden size={16} className="shrink-0 text-ink-3" />
                        </Link>
                      </HandsOver>
                    )}
                  </div>
                </OpeningRow>
              </ListCard>
              {/* Goal F7: the check before any planned trade. Its size against the limit and the tax date, as pictures; its cost is the tick on the line above. */}
              <ListCard title="Check this trade first" titleLook="label">
                <li className="border-b border-line pb-[10px] last:border-b-0">
                  <Row label={sizeLabel} value={sizeWords} plain />
                  <RangeBar
                    fills={!sizeCheck ? [] : [
                      { name: 'Held', share: onTrack(sizeCheck.beforePct), tone: 'quiet' },
                      { name: 'This trade', share: onTrack(sizeCheck.afterPct - sizeCheck.beforePct), tone: 'accent' },
                    ]}
                    mark={{ at: LIMIT_AT, name: `Limit ${maxPositionPct}%` }}
                    label={!sizeCheck ? `${sizeLabel}: not known` : `${sizeLabel}: ${sizeWords}, your limit ${maxPositionPct}%`}
                  />
                  {!sizeCheck && <p className="mt-[6px] text-small text-ink-2">{sizeNotKnown}</p>}
                </li>
                {taxDay && (
                  <li className="border-b border-line py-[12px] last:border-b-0">
                    <p className="mb-[6px] text-sub text-ink-2">12 months held</p>
                    <SpanDashes from="Today" to={taxDay} label={`Bought today, you reach 12 months held on ${taxDay}`} />
                    {/* The rule changes on 1 July 2027, so no discount is promised on that date. */}
                    <div data-cgt-rule className="mt-[6px] text-small text-ink-2">
                      {cgtRuleLines(today!).map((line) => <p key={line}>{line}</p>)}
                    </div>
                    <div className="mt-[2px] text-small text-ink-3">
                      {CGT_SOURCE_LINES.map((line) => <p key={line}>{line}</p>)}
                    </div>
                  </li>
                )}
              </ListCard>
            </>
          )}
          {lastPrice !== null && converts && audRate && (
            <Notice headline={`Shown in ${base}.`} lines={[`${fromUsd ? 'US' : 'ASX'} ${lookedUp ? 'prices' : 'closes'} use ${audRate.rate} AUD per USD.`]} facts={[rateTime ? `Yahoo Finance, ${rateTime}.` : 'Yahoo Finance.', 'The buy price can be changed.']} />
          )}
          {costNotKnown && (
            <Notice kind="caution" headline="No currency cost counted." lines={[`Lyra can't tell which currency ${symbol} is priced in.`, `If it isn't ${base}, turn on Count currency cost in Your limits.`]} />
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
                {limitsInvalid ? 'Fix your limits to see a size' : limitWords}
              </span>
            </span>
            <ChevronRight aria-hidden size={16} className="shrink-0 text-ink-3" />
          </button>
          {(fits || problemCount > 0) && <Action wide disabled={!fits} onClick={copyTicket}>{copied ? 'Copied' : 'Copy these numbers'}</Action>}
          {/* A pretend trade is whole shares at Lyra's own price, so it needs a scan of the name. */}
          {fits && ctx && <TryWithPretendMoney key={symbol} symbol={symbol} cameFrom="plan" plan={{ shares: Math.floor(plan.shares) || undefined, stop: ownLevel(plan.stopPrice), target: ownLevel(gain === null ? null : plan.targetPrice) }} />}
          {fits && !ctx && symbol && <p className="text-center text-xs text-ink-3">You can&apos;t try this one with pretend money yet, because Lyra has no scan of it.</p>}
          <SourceLine source={source} href={howItWorks('plan')} />
        </div>
      </div>
      <Sheet open={limits} title="Your limits" onClose={() => setLimits(false)}>
        <div className="grid grid-cols-1 gap-3">
          <TextField compact label="Account size" inputMode="decimal" value={String(accountSize)} onChange={setTypedAccount} hint={exampleInUse ? 'An example until your cash is in setup.' : leftOut} error={problems.account} />
          <div className="grid grid-cols-1 items-end gap-3 min-[360px]:grid-cols-2">
            <TextField compact label={<>At risk if the stop is hit<span className="sr-only"> (%)</span></>} inputMode="decimal" value={String(riskPct)} onChange={setRiskPct} suffix={percent} error={problems.riskPct} />
            <TextField compact label={<>Most in one name<span className="sr-only"> (%)</span></>} inputMode="decimal" value={String(maxPositionPct)} onChange={setMaxPositionPct} suffix={percent} error={problems.maxPositionPct} />
          </div>
          <ListCard label="Plan options">
            <SwitchRow name="Whole shares only" checked={wholeShares} onChange={setWholeShares} />
            <SwitchRow name="Count currency cost" second={currencyCostWords} checked={crossCurrency} onChange={setCostChoice} />
          </ListCard>
          <Action wide onClick={() => setLimits(false)} disabled={limitsInvalid}>Done</Action>
        </div>
      </Sheet>
    </div>
  );
}

/** A figure row. `sub` sits under the value, as drawn for "0.6% of the account". `plain` is the quiet label over a picture. */
function Row({ label, value, sub, loss = false, plain = false }: { label: string; value: string; sub?: string; loss?: boolean; plain?: boolean }) {
  const tone = loss ? 'text-negative-soft' : plain ? 'font-semibold text-ink' : 'text-ink-2';
  return (
    // The label gives way and wraps between words; a figure is never split ("97.56" over "%" at 320).
    <div className={`flex items-center justify-between gap-3 text-sub ${plain ? 'min-h-[40px] py-[6px]' : 'min-h-[48px] py-2'}`}>
      <span className={`min-w-0 ${plain ? 'text-ink-2' : 'font-semibold text-ink'}`}>{label}</span>
      {sub ? (
        <span className="text-right">
          <span className={`block whitespace-nowrap tabular-nums ${tone}`}>{value}</span>
          <span className="block text-xs text-ink-3">{sub}</span>
        </span>
      ) : (
        <span className={`whitespace-nowrap text-right tabular-nums ${tone}`}>{value}</span>
      )}
    </div>
  );
}
