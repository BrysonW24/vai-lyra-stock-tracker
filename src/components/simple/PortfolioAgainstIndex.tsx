'use client';

import { ChevronDown } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Under } from '@/components/portfolio/AgainstIndexCard';
import { HeadlineFigure, ICON, PlainRow, type FigureLine } from '@/components/ScreenKit';
import { AgainstIndexChart, ChartKeys, ChartOutline, type ChartKey } from '@/components/ScreenKitCharts';
import { SpanSwitch } from '@/components/ScreenKitForms';
import { Sentences } from '@/components/Sentences';
import { SKELETON } from '@/components/phone/Figure';
import type { ClosesRange } from '@/lib/market/daily-closes';
import { RATES_CREDIT } from '@/lib/market/aud-per-usd';
import { inAustralianDollars, type InAustralianDollars } from '@/lib/market/in-australian-dollars';
import { canChartHome, canDrawYou, YOUR_LABELS, youCard, type YouCard } from '@/lib/portfolio-first-card';
import { rangeFor, type ClosesBySymbol, type LineSpan } from '@/lib/portfolio-lines';
import { holdingsKey, requestHoldingActions, type ActionsBySymbol } from '@/lib/request-holding-actions';
import { requestHoldingCloses } from '@/lib/request-holding-closes';
import { requestPortfolioFrame, type FrameMarket } from '@/lib/request-portfolio-frame';
import type { PortfolioHolding } from '@/types/scanner';

const SPANS: Array<{ value: LineSpan; label: string }> = [
  { value: '1W', label: '1W' },
  { value: '1M', label: '1M' },
  { value: '1Y', label: '1Y' },
  { value: 'Bought', label: 'Since bought' },
];
const INDEX = 'S&P 500';

/** What was read for the picture, and which holdings and span it was read for. */
interface Read {
  key: string;
  market: FrameMarket | null;
  closes: ClosesBySymbol | null;
  actions: ActionsBySymbol | null;
}

/** The daily figures the picture is made of. Null while they are being read, or with no holdings to read them for yet. */
function useRead(holdings: PortfolioHolding[] | null, account: boolean, span: LineSpan): Read | null {
  const held = holdings ? holdingsKey(holdings) : '';
  const range: ClosesRange = rangeFor(span);
  const bought = span === 'Bought';
  // Dividends are only in "since bought", so they are asked for there and nowhere else.
  const key = `${range}:${bought}:${account}:${held}`;
  const [read, setRead] = useState<Read | null>(null);
  useEffect(() => {
    if (!held) return undefined;
    let live = true;
    // All of it before anything is drawn, so the comparison never changes its basis while it is being read.
    Promise.all([requestPortfolioFrame(), requestHoldingCloses(held, range), bought ? requestHoldingActions(held, account) : null]).then(([market, closes, actions]) => {
      if (live) setRead({ key, market, closes, actions });
    });
    return () => {
      live = false;
    };
  }, [held, range, bought, account, key]);
  return read?.key === key ? read : null;
}

/**
 * The picture, or why there is none. Holdings all in US dollars are drawn as they are, as the S&P 500 is. With Australian
 * dollar holdings beside them, both lines are restated in Australian dollars, each day at that day's rate (`inAud`).
 */
function cardFor(holdings: PortfolioHolding[], { market, closes, actions }: Read, span: LineSpan): { card: YouCard; inAud?: InAustralianDollars } | { why: string } {
  if (!market) return { why: `The ${INDEX} could not be read just now, so no chart is drawn.` };
  if (canDrawYou(holdings)) return { card: youCard(holdings, market, closes, actions, span) };
  const inAud = inAustralianDollars(holdings, closes, market, actions, market.rates ?? null);
  // No rate is filled in: with none read there is no line, and the card says why.
  if (!inAud) return { why: 'The daily exchange rates could not be read just now, so no chart is drawn.' };
  return { card: youCard(inAud.holdings, inAud.market, inAud.closes, inAud.actions, span, YOUR_LABELS, 'AUD'), inAud };
}

const shortDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** What the opened card says of the money both lines are in, and of the rates when there are any. */
function moneyFacts(inAud: InAustralianDollars | undefined): string[] {
  if (!inAud) return ['Both lines are in US dollars.', 'Daily closes: Yahoo Finance.'];
  const other = inAud.leftOut.filter(({ why }) => why === 'currency').map(({ symbol }) => symbol);
  const unrated = inAud.leftOut.filter(({ why }) => why === 'rate').map(({ symbol }) => symbol);
  return [
    "Both lines are in Australian dollars, each day at that day's exchange rate.",
    // The bank is shut on some days New York is open, so the rate's day is said as the index's only when it is.
    ...(inAud.valuedOn
      ? [inAud.valuedOn.published === inAud.valuedOn.day
          ? `Today's values use the rate of ${shortDay(inAud.valuedOn.published)}, the day the ${INDEX} last closed.`
          : `Today's values use the rate of ${shortDay(inAud.valuedOn.published)}, the last one published before the ${INDEX} closed on ${shortDay(inAud.valuedOn.day)}.`]
      : []),
    ...(other.length ? [`Left out, priced in another currency: ${[...new Set(other)].join(', ')}.`] : []),
    ...(unrated.length ? [`Left out, with no exchange rate for a day of its own: ${[...new Set(unrated)].join(', ')}.`] : []),
    'Daily closes: Yahoo Finance.',
    `Exchange rates: ${RATES_CREDIT.name}.`,
    `${RATES_CREDIT.worked}.`,
  ];
}

/**
 * Home's first card, as home-v3.html draws it (approved by the founder, 24 Dec 2026): the day's move over its dollars
 * and the S&P 500's day, then your portfolio against the S&P 500 over a week, a month, a year or since you bought, and
 * the total, which opens Portfolio.
 *
 * Every part has its room from the first drawing, read or not: the figure, the chart, its two names and the line that
 * says its day. So nothing on Home moves when the figures arrive, or when another span is picked.
 *
 * The line is for holdings that are all in US dollars. Any other needs each day's exchange rate to be set against a US
 * index, and that history is not read yet, so those holdings get a sentence in the chart's place and no switch.
 */
export function PortfolioAgainstIndex({ name = 'Your portfolio', sample = false, head, total, holdings, inUsDollars = true, account, waiting, children }: {
  /** What the card is called: Look around's sample says it is one. */
  name?: string;
  /** Look around's sample: nobody holds it, so it has no line of its own, as on Portfolio. */
  sample?: boolean;
  /** The day's figure. Null while it is being read. */
  head: { label: string; value: string; tone?: 'up' | 'down' | 'flat'; line: FigureLine } | null;
  /** Under the total's row, and only for what follows the reader's own press (a refresh's earlier prices): anything
   *  put here on a first view would arrive late and move Home. */
  children?: ReactNode;
  /** The total's row. Null while it is being read: the row still opens Portfolio. */
  total: { value: string; second: string } | null;
  /** What the picture is of. Null while they are being read. */
  holdings: PortfolioHolding[] | null;
  /** While `holdings` is null: whether they are all in US dollars, so the card keeps the room it will need. */
  inUsDollars?: boolean;
  account: boolean;
  /** What is being read, for a screen reader. */
  waiting?: string;
}) {
  const [span, setSpan] = useState<LineSpan>('1M');
  const inDollars = holdings ? canChartHome(holdings) : inUsDollars;
  const charted = inDollars && !sample;
  const read = useRead(charted ? holdings : null, account, span);
  const drawn = useMemo(() => (holdings && read ? cardFor(holdings, read, span) : null), [holdings, read, span]);
  const card = drawn && 'card' in drawn ? drawn.card : null;
  const part = card?.head.label === YOUR_LABELS.part;
  const keys: ChartKey[] = card?.yours
    ? [
        { name: part ? 'Part of yours' : 'Your portfolio', value: card.yours, slot: 'own' },
        card.indexKey ? { name: INDEX, value: card.indexKey.value, slot: 'index' } : { name: INDEX, value: 'not read', slot: 'index' },
      ]
    : [];
  const why = drawn && 'why' in drawn ? [drawn.why] : card && !card.chart ? card.facts : [];

  return (
    <section className="terminal-panel overflow-hidden rounded-panel" aria-busy={!head || (holdings !== null && charted && !read) || undefined} data-home-portfolio>
      <h2 className="sr-only">{name}</h2>
      {waiting ? <p role="status" className="sr-only">{waiting}</p> : null}
      <div role="group" aria-label={name} className="px-[16px] pb-[8px] pt-[16px]">
        {head ? (
          <HeadlineFigure label={head.label} value={head.value} valueTone={head.tone} lines={[head.line]} />
        ) : (
          // The figure's own room, with grey shapes in it.
          <div aria-hidden className="relative">
            <HeadlineFigure label={'\u00a0'} value={'\u00a0'} lines={[{ figure: '\u00a0' }]} />
            <span data-skeleton className={`absolute inset-y-[4px] left-0 block w-[180px] ${SKELETON}`} />
          </div>
        )}
      </div>
      {charted ? <div className="px-[16px]">
        {/* The chosen span is set bolder, so wider, and Safari's letters are wider again. On the smallest phone the four
            never go to a second line: with no room left, "Since bought" takes two lines inside its own button. */}
        <div className="max-[359px]:[&>[role=radiogroup]]:flex-nowrap max-[359px]:[&_[role=radio]]:px-[2px] max-[359px]:[&_[role=radio]]:leading-[16px]">
          <SpanSwitch label="Period" value={span} onChange={setSpan} options={SPANS} />
        </div>
        <div className="mt-[12px] min-h-[136px]">
          {!drawn ? <ChartOutline /> : card?.chart ? (
            <AgainstIndexChart own={card.chart.own} index={card.chart.index} days={card.chart.days} label={card.chart.label} />
          ) : (
            <p className="text-sub leading-[1.4] text-ink-2"><Sentences plain headline={why[0] ?? 'No chart is drawn.'} lines={why.slice(1)} /></p>
          )}
        </div>
        {/* On a phone the two names take a line each, whatever their figures: side by side, one more digit put the second
            on a new line. So there is room for both before they are read, and the same room after. */}
        <div className="mt-[4px] min-h-[52px] max-[479px]:[&>ul]:flex-col min-[480px]:min-h-[24px]">
          <ChartKeys label="Lines in the chart" keys={keys} />
        </div>
        <details className="group/measured">
          <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-[12px] text-xs text-ink-3 [&::-webkit-details-marker]:hidden">
            <span className="min-w-0">{!drawn ? 'Reading the daily prices' : card?.to ? `${part ? 'Part of your holdings' : 'Daily closes'} to ${card.to}, Yahoo Finance` : 'How this is measured'}</span>
            <ChevronDown aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 transition-transform group-open/measured:rotate-180" />
          </summary>
          <div className="pb-[12px]">
            <Under
              facts={[
                ...(card ? [...card.head.notes, ...(card.chart ? card.facts : [])] : ['One line is your holdings.', `The dashed line is the ${INDEX}.`]),
                ...moneyFacts(drawn && 'card' in drawn ? drawn.inAud : undefined),
              ]}
              open={card?.open}
            />
          </div>
        </details>
      </div> : <p className="px-[16px] pb-[12px] text-sub leading-[1.4] text-ink-2"><Sentences plain headline={inDollars ? `Not set against the ${INDEX} yet.` : `Not set against the ${INDEX} yet, as not every holding is in US dollars.`} lines={['Portfolio has a line for each one.']} /></p>}
      <ul className="border-t border-line px-[16px]">
        <PlainRow tall chevron href="/portfolio" name={total?.value ?? 'Open portfolio'} second={total?.second ?? '\u00a0'} />
      </ul>
      {children ? <div className="space-y-[4px] px-[16px] pb-[12px] empty:hidden">{children}</div> : null}
    </section>
  );
}
