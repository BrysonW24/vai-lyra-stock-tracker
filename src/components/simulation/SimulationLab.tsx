'use client';

import { sharedCloseDay } from '@/lib/price-as-of';
import { useEffect, useId, useState, useMemo, type ReactNode } from 'react';
import { Clock, PieChart, Trophy } from 'lucide-react';
import { changesMoney, tradeCurrency } from '@/lib/symbols';
import type { PortfolioHolding, SignalRow } from '@/types/scanner';
import {
  calculateScenarioOutcomes,
  calculateCompoundingProjection,
  calculateWinRate,
  fullSimulationAnalysis,
  type TradeInputs,
} from '@/lib/simulation';
import { formatCurrency, formatNumber, formatPercent, formatWholeCurrency, toneClass } from '@/lib/format';
import { buildLocalPortfolioHoldings } from '@/lib/local-dashboard';
import { EmptyState, ListCard, Notice, PlainRow, SourceLine, Tag, TextAction } from '@/components/ScreenKit';
import { CurrencyNotSet } from '@/components/CurrencyNotSet';
import { OpeningRow } from '@/components/ScreenKitForms';
import { useSoloQuotes } from '@/lib/use-solo-quotes';
import { readMeasuredWinRate, type MeasuredWinRate } from '@/lib/measured-win-rate';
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

/** The name the page opens on when the reader holds none it can price. */
const EXAMPLE_TICKER = 'AMD';

/** A name's price, in the reader's currency only: 0 when there is none, it is in another, or none is saved. */
function priceIn(currency: string, symbol: string, signals: SignalRow[], holdings: PortfolioHolding[]): number {
  const held = holdings.find((h) => h.symbol === symbol);
  if (currency === '' || tradeCurrency(symbol, held?.currency) !== currency) return 0;
  const price = signals.find((signal) => signal.symbol === symbol)?.close || held?.currentPrice || 0;
  return price > 0 ? price : 0;
}

const CURRENCY_NAMES: Record<string, string> = {
  USD: 'US dollars', AUD: 'Australian dollars', NZD: 'New Zealand dollars', GBP: 'British pounds', EUR: 'euros', CAD: 'Canadian dollars',
};
/** The currency as a reader writes it: A$, NZ$, US$, £. */
const currencySign = (currency: string) => (currency === 'USD' ? 'US$' : formatCurrency(0, currency).replace(/[\d.,\s]/g, ''));

/**
 * What the reader's win rate is set beside (row 433, V4-063): Track Record's own figure, that there is none yet, or
 * that it could not be read (undefined: still being read, when only a guess better than even is noted). Nothing is said of a guess at or under what was measured.
 */
export function winRateNote(assumed: number, measured: MeasuredWinRate | null | undefined): string[] | null {
  const yours = `${assumed}% is your assumption.`;
  if (measured === undefined) return assumed > 50 ? [yours, 'Reading what Track Record measured...'] : null;
  if (!measured) return [yours, 'Track Record could not be read, so there is nothing measured to set it beside.'];
  if (measured.kind === 'none') {
    const few = measured.count > 0 ? ` (${measured.count} so far, too few to read)` : '';
    return [yours, `Track Record has no measured rate yet${few}, so there is nothing to set it beside.`];
  }
  if (assumed <= measured.ratePct) return null;
  return [
    yours,
    `Track Record: ${measured.ratePct}% of ${measured.count.toLocaleString('en-US')} strong setups were above costs after 20 days.`,
    'A higher figure makes the projection look better than anything measured.',
  ];
}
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
/**
 * A scenario row says how it ends only where it reaches the trade's stop or target, as drawn ("-$160 at the
 * stop"). Past one, the figure stands only for a trade still held: a filled stop would have ended it sooner.
 */
export function scenarioEnd(move: number, stopPct: number, targetPct: number): string {
  const words = scenarioWords(move, stopPct, targetPct);
  if (words.startsWith('past ')) return `if held ${words}`;
  return words.startsWith('at ') ? words : '';
}
/** A move as drawn: "+25%", "0%", "-12%", with no trailing zeros. */
const signedMove = (move: number) => `${move > 0 ? '+' : ''}${Number(move.toFixed(2))}%`;

function ScenarioNumber({ value, onAccept, labelId, min, max, whole = false, emptyAtZero = false }: {
  labelId: string;
  value: number;
  onAccept: (value: number) => void;
  min?: number;
  max?: number;
  whole?: boolean;
  /** 0 means "none yet": the box is empty rather than showing a price of 0. */
  emptyAtZero?: boolean;
}) {
  const hintId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  // A stored close can carry float noise (432.2000005449219): the box shows it as a person would type it.
  const shown = emptyAtZero && value === 0 ? '' : String(Number(value.toFixed(4)));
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
        {hint}{invalid && shown && ` Results still use ${shown}.`}
      </span>
    </>
  );
}

export function SimulationLab({ portfolio, signals, soloMode = false, baseCurrency }: SimulationLabProps) {
  const [activePortfolio, setActivePortfolio] = useState(portfolio);
  // Empty means the reader has saved none: amounts are plain numbers and the page says so. Nobody signed in
  // (the example tour, built on US-listed names) shows its examples in US dollars.
  const opensIn = baseCurrency === undefined && !soloMode ? 'USD' : (baseCurrency?.toUpperCase() ?? '');
  const [activeCurrency, setActiveCurrency] = useState(opensIn);
  // A signed-in reader opens on a name they hold in their own currency. With none it is AMD, whose price is
  // filled in only for a US dollar reader: 512.84 read as A$ was a wrong figure (Lyra-comms, 21 Dec).
  const opensOn = (baseCurrency === undefined ? undefined : portfolio.find((h) => !h.retired && priceIn(opensIn, h.symbol, signals, portfolio) > 0)?.symbol) ?? EXAMPLE_TICKER;
  // Input state
  const [availableCash, setAvailableCash] = useState(5000);
  // Solo's book and currency are read in the browser, so it starts empty rather than on a name it may not keep.
  const [ticker, setTicker] = useState(soloMode ? '' : opensOn);
  const [tradeAmount, setTradeAmount] = useState(2000);
  const [entryPrice, setEntryPrice] = useState(() => (soloMode ? 0 : priceIn(opensIn, opensOn, signals, portfolio)));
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
  // More opens the eight boxes after the drawing's first four. "Example numbers" shows while the starting
  // values are untouched, as the mockup says it.
  const [more, setMore] = useState(false);
  const [touched, setTouched] = useState(false);
  const accept = (set: (value: number) => void) => (value: number) => {
    setTouched(true);
    set(value);
  };
  // A price belongs to its ticker: a new one takes its own, never the last one's. With none, or one in another
  // currency than the amounts here, it is 0 and the page asks for the price.
  const changeTicker = (next: string) => {
    setTouched(true);
    setTicker(next);
    const symbol = next.trim();
    if (symbol === ticker.trim()) return;
    setEntryPrice(priceIn(activeCurrency, symbol, signals, activePortfolio));
  };

  const quotes = useSoloQuotes(signals, soloMode);

  // Read once, when More first opens: the win rate box is behind it. Undefined until the read answers.
  const [measuredRate, setMeasuredRate] = useState<MeasuredWinRate | null>();
  const [rateAsked, setRateAsked] = useState(false);
  useEffect(() => { if (more) setRateAsked(true); }, [more]);
  useEffect(() => {
    if (!rateAsked) return;
    let alive = true;
    void readMeasuredWinRate().then((rate) => { if (alive) setMeasuredRate(rate); });
    return () => { alive = false; };
  }, [rateAsked]);
  const rateNote = winRateNote(winRateAssumption, measuredRate);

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
    const accountCurrency =
      loadOnboardingSummary()?.capital?.baseCurrency?.toUpperCase() ?? '';
    const held = loadLocalHoldings();
    const first = held.find((holding) => tradeCurrency(holding.symbol) === accountCurrency) ?? held[0];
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

  // Why the price is empty, for a name Lyra knows is priced in another currency. A ticker it does not know
  // (or one still being typed) gets no claim about its currency. No-break spaces keep "US dollars" whole at 320.
  const symbol = ticker.trim();
  // The price Lyra put in the box is not something the reader typed: said while it is still there.
  const scan = signals.find((signal) => signal.symbol === symbol);
  const scanDay = scan && sharedCloseDay([{ symbol, stamp: scan.lastUpdated, priceDay: scan.priceDay, priceFinal: scan.priceFinal }]);
  const filled = scan && !scan.sample && entryPrice > 0 && entryPrice === scan.close ? ` and Yahoo Finance's ${symbol} price${scanDay ? `, ${scanDay} close` : ''}` : '';
  const heldHere = activePortfolio.find((h) => h.symbol === symbol);
  const pricedIn = tradeCurrency(symbol, heldHere?.currency);
  const known = symbol === EXAMPLE_TICKER || heldHere !== undefined || signals.some((signal) => signal.symbol === symbol);
  const otherCurrency = !(entryPrice > 0) && known && pricedIn !== 'unknown' && pricedIn !== activeCurrency
    ? {
        line: `${symbol} is priced in ${(CURRENCY_NAMES[pricedIn] ?? pricedIn).replace(/ /g, '\u00a0')}.`,
        second: `Enter its price in ${activeCurrency ? currencySign(activeCurrency) : 'your currency'}.`,
      }
    : null;

  // With no currency saved, the figures are in the share's own money and none is changed.
  const paysToChange = activeCurrency === '' ? false : changesMoney(heldHere?.currency ?? pricedIn, activeCurrency);
  const crossCurrency = paysToChange ?? false;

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
      crossCurrency,
    };

    // Exposure is a share of cash in one currency, so only holdings in that currency count.
    return fullSimulationAnalysis(inputs, activePortfolio?.filter((h) => h.currency === activeCurrency) ?? null);
  }, [availableCash, ticker, tradeAmount, entryPrice, stopPercent, targetPercent, holdingPeriodDays, crossCurrency, activePortfolio, activeCurrency]);

  // Scenarios with custom bull/bear moves
  const scenarios = useMemo(() => {
    return calculateScenarioOutcomes(
      analysis.inputs,
      analysis.sizing,
      bullMovePercent,
      bearMovePercent
    );
  }, [analysis, bullMovePercent, bearMovePercent]);

  // Compounding projection
  const compoundingData = useMemo(() => {
    return calculateCompoundingProjection(availableCash, monthlyTargetPercent, numberOfTrades);
  }, [availableCash, monthlyTargetPercent, numberOfTrades]);

  // Win rate needed, for THIS trade: what its stop loses and its target makes after costs (34% for $2,000 at a 6%
  // stop and 14% target: 136.40 / (136.40 + 263.60)). With no stop or no target there is no figure, not an assumed 50%.
  const winRateAnalysis = useMemo(() => {
    const { riskDollar, rewardDollar } = analysis.riskReward;
    if (!(stopPercent > 0) || !(targetPercent > 0) || !(riskDollar > 0) || !(rewardDollar > 0)) return null;
    return calculateWinRate(rewardDollar, riskDollar);
  }, [analysis, stopPercent, targetPercent]);
  // Both are set, and the cost to buy and sell takes everything the target makes.
  const costsUseUpTarget = stopPercent > 0 && targetPercent > 0 && analysis.riskReward.rewardDollar <= 0;
  const hasStop = stopPercent > 0;
  const hasTarget = targetPercent > 0;
  // EV at the USER'S win-rate assumption (calculateWinRate's own EV is $0 by construction at breakeven).
  const assumptionEv = winRateAnalysis
    ? (winRateAnalysis.avgWinDollar * winRateAssumption) / 100 - winRateAnalysis.avgLossDollar * (1 - winRateAssumption / 100)
    : 0;

  const field = (id: string, label: string, input: ReactNode) => (
    <label className="grid min-w-0 gap-1" key={id}>
      <span id={id} className="text-sub font-medium text-ink-2">{label}</span>
      {input}
    </label>
  );
  // A box behind More (Entry price, Trade amount): open More and go to that box.
  const openField = (id: string) => {
    setMore(true);
    requestAnimationFrame(() => {
      const input = document.querySelector<HTMLInputElement>(`input[aria-labelledby="${id}"]`);
      input?.scrollIntoView?.({ block: 'center' });
      input?.focus({ preventScroll: true });
    });
  };
  // Money in whole dollars, as drawn ("+$384", "$14,258"); a price per share keeps its cents.
  const whole = (value: number) => formatWholeCurrency(value, activeCurrency);
  const signedWhole = (value: number) => `${Math.round(value) > 0 ? '+' : ''}${whole(value)}`;
  const months = compoundingData.length - 1;
  const finalBalance = compoundingData[months]?.endBalance ?? availableCash;
  // The kit never wraps a row's value: past seven characters ("+$500,000") the words that end an outcome join
  // its price line, or the row's name is squeezed to a column of letters at 320.
  const endsBeside = scenarios.every((s) => signedWhole(s.pnlDollar).length <= 7);
  // Over 100% it keeps a decimal, so "100% of cash" is not said beside "Larger than your cash".
  const weight = analysis.riskReward.positionWeightPercent;
  const shares = analysis.sizing.shares.toLocaleString('en-US', { maximumFractionDigits: 2 });

  return (
    <div className="space-y-3 pb-20 md:pb-0">
      {!touched && (
        <p className="flex flex-wrap items-center gap-2">
          <Tag kind="caution">Example numbers</Tag>
          <span className="text-sub text-ink-3">Change them to your own.</span>
        </p>
      )}
      {/* Two columns from a wide screen: the form left, what it works out right. */}
      <section className="grid gap-3 xl:grid-cols-[360px_1fr]">
        <aside className="terminal-panel h-fit rounded-panel p-3">
          {!activeCurrency && (soloMode || baseCurrency === null) && (
            <div className="mb-3"><CurrencyNotSet leftOut="Amounts here are plain numbers, not in any currency." /></div>
          )}
          {/* The drawing's first four; the two results at the top of the page read the cash, stop and target. */}
          <div className="grid grid-cols-2 items-end gap-2">
            {field('simulation-ticker', 'Ticker', (
              <input
                type="text"
                value={ticker}
                aria-labelledby="simulation-ticker"
                onChange={(e) => changeTicker(e.target.value.toUpperCase())}
                className="min-h-11 min-w-0 w-full rounded-control border border-line-strong bg-panel px-3 text-body tabular-nums text-ink-title outline-none focus:border-blue-focus/50 focus:ring-1 focus:ring-blue-focus/30"
              />
            ))}
            {field('simulation-available-cash', 'Cash', <ScenarioNumber labelId="simulation-available-cash" value={availableCash} onAccept={accept(setAvailableCash)} min={0} />)}
            {field('simulation-stop-loss', 'Stop loss %', <ScenarioNumber labelId="simulation-stop-loss" value={stopPercent} onAccept={accept(setStopPercent)} min={0} />)}
            {field('simulation-target-profit', 'Target %', <ScenarioNumber labelId="simulation-target-profit" value={targetPercent} onAccept={accept(setTargetPercent)} min={0} />)}
          </div>
          <div id="simulation-more" className={more ? 'mt-2 grid grid-cols-2 items-end gap-2' : 'hidden'}>
            {/* Not drawn, and kept: the price and the amount are what the sizing reads. */}
            {field('simulation-entry-price', 'Entry price', <ScenarioNumber labelId="simulation-entry-price" value={entryPrice} onAccept={accept(setEntryPrice)} min={0} emptyAtZero />)}
            {field('simulation-trade-amount', 'Trade amount', <ScenarioNumber labelId="simulation-trade-amount" value={tradeAmount} onAccept={accept(setTradeAmount)} min={0} />)}
            {field('simulation-holding-period', 'Holding days', <ScenarioNumber labelId="simulation-holding-period" value={holdingPeriodDays} onAccept={accept(setHoldingPeriodDays)} whole min={1} />)}
            {field('simulation-bull-move', 'Bull move %', <ScenarioNumber labelId="simulation-bull-move" value={bullMovePercent} onAccept={accept(setBullMovePercent)} />)}
            {field('simulation-bear-move', 'Bear move %', <ScenarioNumber labelId="simulation-bear-move" value={bearMovePercent} onAccept={accept(setBearMovePercent)} />)}
            {field('simulation-monthly-target', 'Monthly target %', <ScenarioNumber labelId="simulation-monthly-target" value={monthlyTargetPercent} onAccept={accept(setMonthlyTargetPercent)} min={0} />)}
            {field('simulation-number-of-months', 'Months', <ScenarioNumber labelId="simulation-number-of-months" value={numberOfTrades} onAccept={accept(setNumberOfTrades)} whole min={1} />)}
            {field('simulation-assumed-win-rate', 'Win rate %', <ScenarioNumber labelId="simulation-assumed-win-rate" value={winRateAssumption} onAccept={accept(setWinRateAssumption)} min={0} max={100} />)}
          </div>
          {rateNote && (
            <p role="note" className={more ? 'mt-2 text-xs leading-snug text-accent' : 'hidden'}>
              {rateNote.map((line) => <span key={line} className="block">{line}</span>)}
            </p>
          )}
          {soloMode && (
            <p className={more ? 'mt-2 text-xs leading-snug text-blue-info' : 'hidden'}>
              Solo treats every amount as {activeCurrency || 'one currency'} and does not convert currencies.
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
            <div className="terminal-panel rounded-panel">
              <EmptyState
                line={otherCurrency?.line ?? (symbol.length > 0 && entryPrice > 0
                  ? 'Enter a trade amount above 0'
                  : `Enter a ticker and a positive ${activeCurrency ? `${activeCurrency} ` : ''}entry price`)}
                second={otherCurrency?.second ?? 'Then the results show.'}
                action={!(entryPrice > 0)
                  ? <TextAction label="Change Entry price" onClick={() => openField('simulation-entry-price')} />
                  : !(tradeAmount > 0)
                    ? <TextAction label="Change Trade amount" onClick={() => openField('simulation-trade-amount')} />
                    : undefined}
              />
            </div>
          ) : (
            <>
              {/* The two results a reader looks for first, the largest figures on the page. */}
              <section aria-label="If the trade ends at its target or its stop" className="grid grid-cols-2 gap-2">
                {[
                  // With no target or no stop there is only the cost, which is not what hitting one would make or lose.
                  hasTarget
                    ? ['If it hits the target', signedWhole(analysis.riskReward.rewardDollar), toneClass(analysis.riskReward.rewardDollar), `${formatPercent((analysis.riskReward.rewardDollar / availableCash) * 100)} of cash`]
                    : ['If it hits the target', 'n/a', 'text-ink-3', 'No target set'],
                  hasStop
                    ? ['If it hits the stop', signedWhole(-analysis.riskReward.riskDollar), toneClass(-1), `${formatPercent(analysis.riskReward.riskPercent)} of cash`]
                    : ['If it hits the stop', 'n/a', 'text-ink-3', 'No stop set'],
                ].map(([label, value, tone, share]) => (
                  <div className="terminal-panel min-w-0 rounded-panel p-3" key={label}>
                    <p className="text-small text-ink-3">{label}</p>
                    {/* A figure never splits: past eight characters ("+$500,000") it steps down a size to fit a 320 tile. */}
                    <p className={`numeric mt-[2px] whitespace-nowrap font-mono ${value.length > 8 ? 'text-body' : 'text-title'} font-bold tabular-nums ${tone}`}>{value}</p>
                    <p className="text-small text-ink-3">{share}</p>
                  </div>
                ))}
              </section>

              <p className="text-small text-ink-3">{`Every result counts about ${cur(analysis.sizing.tradeCost)} to buy and sell.`}</p>
              {paysToChange === null && (
                <p className="text-small text-ink-2">{`No currency cost is counted: Lyra can't tell which currency ${symbol} is priced in.`}</p>
              )}

              {/* Bull, base and bear in that order, each with the price it ends at. A row says how it ends only
                  where it reaches the stop or target. */}
              <ListCard title="Three outcomes">
                {scenarios.map((s, i) => {
                  const end = scenarioEnd(s.priceMove, stopPercent, targetPercent);
                  return (
                    <PlainRow
                      key={s.label}
                      name={`${['Bull', 'Base', 'Bear'][i]} · ${signedMove(s.priceMove)}`}
                      value={endsBeside && end ? `${signedWhole(s.pnlDollar)} ${end}` : signedWhole(s.pnlDollar)}
                      second={!endsBeside && end ? `${cur(s.resultPrice)} ${end}` : cur(s.resultPrice)}
                      tone={Math.round(s.pnlDollar) > 0 ? 'up' : Math.round(s.pnlDollar) < 0 ? 'down' : 'flat'}
                    />
                  );
                })}
              </ListCard>
            </>
          )}

          {/* The rest of what the numbers work out, each one row that opens in place. Its figure sits under the
              name, never clamped, so no number is cut short on a phone. */}
          <ul className="terminal-panel rounded-panel px-4">
            {scenarioReady && (
              <OpeningRow
                name="Position size"
                icon={PieChart}
                preview={`${shares} shares · ${formatPercent(weight, weight > 100 ? 1 : 0)} of cash`}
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
                      [`Risk ${unit}`, hasStop ? cur(analysis.riskReward.riskDollar) : 'n/a', hasStop ? toneClass(-1) : 'text-ink-3'],
                      [`Reward ${unit}`, hasTarget ? cur(analysis.riskReward.rewardDollar) : 'n/a', hasTarget ? toneClass(analysis.riskReward.rewardDollar) : 'text-ink-3'],
                      ['R:R ratio', analysis.riskReward.riskRewardRatio === null ? 'n/a' : formatNumber(analysis.riskReward.riskRewardRatio, 2), 'text-ink-title'],
                      ['Risk % capital', hasStop ? formatPercent(analysis.riskReward.riskPercent) : 'n/a', hasStop ? toneClass(-1) : 'text-ink-3'],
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
                icon={Trophy}
                group="discover"
                preview={winRateAnalysis ? `${formatPercent(winRateAnalysis.requiredWinRatePercent, 0)} to break even` : costsUseUpTarget ? 'Costs use up the target' : 'Needs a stop and a target'}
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
                  <p className="text-xs leading-5 text-ink-2">
                    {costsUseUpTarget
                      ? 'The cost to buy and sell uses up all this target makes, so even a win makes no money.'
                      : 'Enter a stop loss and a target profit above 0% to see the win rate this trade needs.'}
                  </p>
                )}
              </OpeningRow>
            )}
            <OpeningRow name="Compounding over months" icon={Clock} chevron="right">
              <CompoundingProjectionChart data={compoundingData} />
              <ul>
                <PlainRow name="Start" value={whole(availableCash)} />
                <PlainRow name={`After ${months} months at ${Number(monthlyTargetPercent.toFixed(2))}% a month`} value={whole(finalBalance)} />
              </ul>
            </OpeningRow>
          </ul>
          {scenarioReady && tradeAmount > availableCash && (
            <Notice kind="caution" headline="Larger than your cash" lines={['This trade needs money you have not entered.']} />
          )}
          <SourceLine words={`Worked out from what you typed${filled}. Not a forecast.`} />
        </div>
      </section>
    </div>
  );
}

// =============================================================================
// COMPOUNDING PROJECTION MINI CHART
// =============================================================================

/** The balance month by month, as drawn: a line over a light fill. The rows under it give the figures. */
function CompoundingProjectionChart({ data }: { data: Array<{ month: number; endBalance: number }> }) {
  const balances = data.map((d) => d.endBalance);
  const minBalance = Math.min(...balances);
  const maxBalance = Math.max(...balances);
  const range = maxBalance - minBalance || 1;

  const width = 300;
  const height = 100;
  const pad = 6;
  const step = data.length > 1 ? width / (data.length - 1) : 0;
  const points = data.map((d, i) => `${(step * i).toFixed(2)} ${(height - pad - ((d.endBalance - minBalance) / range) * (height - pad * 2)).toFixed(2)}`);
  const line = points.map((point, i) => `${i === 0 ? 'M' : 'L'} ${point}`).join(' ');

  return (
    // SVG paints use Tailwind stroke-/fill- token classes (presentation attributes cannot resolve CSS var()).
    <svg aria-hidden className="mb-1 h-24 w-full" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
      {data.length > 1 && <path d={`${line} L ${width} ${height} L 0 ${height} Z`} className="fill-blue-focus opacity-10" />}
      <path d={line} fill="none" className="stroke-blue-focus" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
