'use client';

import { useEffect, useMemo, useState } from 'react';
import { HandsOver } from '@/components/HandsOver';
import { HeadlineFigure, RowActions, TextAction, kitLabelClass } from '@/components/ScreenKit';
import { KeptRoom } from '@/components/ScreenKitCards';
import { AgainstIndexChart, ChartKeys, ChartOutline, LinesChart, PinKeys, seriesSlots, type ChartKey } from '@/components/ScreenKitCharts';
import { Segmented, SpanSwitch } from '@/components/ScreenKitForms';
import { SKELETON } from '@/components/phone/Figure';
import { Sentences } from '@/components/Sentences';
import { OnYourLine, type WaysIn } from '@/components/portfolio/OnYourLine';
import { onYourLine, type OnYourLine as LineRead } from '@/lib/line-marks';
import type { ClosesRange } from '@/lib/market/daily-closes';
import { canChartHome, canDrawYou, expectedHoldingsCard, firstSpan, firstView, holdingsCard, YOUR_LABELS, youCard, type CardLabels, type CardView, type HoldingsCard } from '@/lib/portfolio-first-card';
import { namesBySize, rangeFor, type ClosesBySymbol, type LineSpan } from '@/lib/portfolio-lines';
import { ADD_PURCHASE_DATE_HREF } from '@/lib/portfolio-totals';
import { holdingsKey, requestHoldingActions, type ActionsBySymbol } from '@/lib/request-holding-actions';
import { requestHoldingCloses } from '@/lib/request-holding-closes';
import { inAustralianDollars, rateFacts } from '@/lib/market/in-australian-dollars';
import { requestPortfolioFrame, type FrameMarket } from '@/lib/request-portfolio-frame';
import { readSales, type SalesRead } from '@/lib/saved-sales-client';
import type { PortfolioHolding } from '@/types/scanner';

const SPANS: Array<{ value: LineSpan; label: string }> = [
  { value: '1W', label: '1W' },
  { value: '1M', label: '1M' },
  { value: '1Y', label: '1Y' },
  { value: 'Bought', label: 'Since bought' },
];
const INDEX = 'S&P 500';
/** Said in place of the one line when a book in both currencies has no daily rates to be restated with. */
const NO_RATES = 'The daily exchange rates could not be read just now, so no one line is drawn.';
/** By holding, in place of the rate facts' first line: the lines there are not restated, only the figure over them. */
const FIGURE_IN_AUD = ["The figure above is in Australian dollars, each day at that day's exchange rate.", "Each line here is in its share's own currency."];
/** A broker file can leave thirty holdings without a date: the sentence counts them, and the first few can be opened from here. */
const LINKS = 3;

/** The lines under a picture, one sentence to a line, and the holdings a reader can open to add what is missing. */
export function Under({ facts, open = [] }: { facts: string[]; open?: string[] }) {
  if (facts.length === 0 && open.length === 0) return null;
  return (
    <div className="mt-[8px]">
      {facts.length ? (
        <p className="text-small leading-[1.4] text-ink-3">
          <Sentences plain headline={facts[0]!} lines={facts.slice(1)} />
        </p>
      ) : null}
      {open.length ? (
        <div className="mt-[8px]">
          <RowActions>
            {open.slice(0, LINKS).map((symbol) => (
              <HandsOver key={symbol} to="purchase-date" symbol={symbol} className="inline-flex">
                <TextAction href={ADD_PURCHASE_DATE_HREF} label={`Open ${symbol}`} ariaLabel={`Open ${symbol} to add its purchase date`} />
              </HandsOver>
            ))}
          </RowActions>
        </div>
      ) : null}
    </div>
  );
}

function TellDrawn({ drawn, tell }: { drawn: boolean; tell?: (drawn: boolean) => void }) {
  useEffect(() => tell?.(drawn), [drawn, tell]);
  return null;
}

/**
 * Portfolio's first card, as portfolio-v3.html draws it (approved by the founder, 24 Dec 2026): your holdings
 * against the S&P 500 as a picture, as one line or a line for each holding, over a week, a month, a year or
 * since you bought. What it says and draws is worked out in `@/lib/portfolio-first-card`; this places kit pieces.
 *
 * A book with US and Australian dollar holdings has its one line too: both are restated in Australian dollars at each
 * day's exchange rate (`inAustralianDollars`), the S&P 500 beside them, and the card names the rates' source under the
 * line. With no daily rates the one line says so and draws nothing. A book with no US dollar holding has a line for each
 * holding only.
 *
 * Where only the lines for each holding are drawn, as on Look around's sample, the card has its whole room while the
 * prices are read: the lines over the switch, the chart, its names and its sentences, all as they will be. So what is
 * under it does not move when they arrive. When they cannot be read it is as short as its one sentence, with no gap.
 */
export function AgainstIndexCard({ holdings, account = false, salesKept = account, labels = YOUR_LABELS, period, onPeriod, onOpen, hrefOf, plain = false, onDrawn }: {
  holdings: PortfolioHolding[];
  account?: boolean;
  /** The sales are in an account. A visitor on Look around has none there, so none are asked for. */
  salesKept?: boolean;
  /** What the card calls these holdings. Yours unless said otherwise, such as a sample's. */
  labels?: CardLabels;
  /** The page's own period, where other charts follow this card's switch. Without them the card keeps its own. */
  period?: LineSpan;
  onPeriod?: (period: LineSpan) => void;
  /** The picture alone, as setup's last screen draws it: no switches, no rows under it, and no link to another page. */
  plain?: boolean;
  /** Told whether the one line is on screen, for words that depend on it. */
  onDrawn?: (drawn: boolean) => void;
} & WaysIn) {
  const held = holdingsKey(holdings);
  const you = !labels.eachOnly && canChartHome(holdings);
  const [view, setView] = useState<CardView>(() => (labels.eachOnly ? 'holdings' : firstView(holdings)));
  const [own, setOwn] = useState<LineSpan>(() => firstSpan(holdings));
  const span = period ?? own;
  const [base, setBase] = useState<{ market: FrameMarket | null; actions: ActionsBySymbol | null; sales: SalesRead | null } | null>(null);
  /** The mark whose words are open. It is one of the period's own, so another period opens with none. */
  const [pin, setPin] = useState<{ span: LineSpan; place: number } | null>(null);
  const [closes, setCloses] = useState<Partial<Record<ClosesRange, { key: string; read: ClosesBySymbol | null }>>>({});
  const range = rangeFor(span);

  useEffect(() => {
    let live = true;
    // All before anything is drawn, so the comparison never changes its basis and no mark arrives after the line.
    Promise.all([requestPortfolioFrame(), held ? requestHoldingActions(held, account) : null, held && salesKept && you ? readSales() : null]).then(([market, actions, sales]) => {
      if (live) setBase({ market, actions, sales });
    });
    return () => {
      live = false;
    };
  }, [held, account, salesKept, you]);

  useEffect(() => {
    if (!held) return undefined;
    let live = true;
    requestHoldingCloses(held, range).then((read) => {
      if (live) setCloses((kept) => ({ ...kept, [range]: { key: held, read } }));
    });
    return () => {
      live = false;
    };
  }, [held, range]);

  const rate = base?.market?.audPerUsd ?? null;
  // One colour a holding for the whole page, from every holding, so a picture that leaves one out keeps the rest.
  const slots = useMemo(() => seriesSlots(namesBySize(holdings, rate)), [holdings, rate]);

  const read = closes[range]?.key === held ? closes[range]! : null;
  const loading = base === null || read === null;
  /** What the card will be, for its room alone: none of it is seen or heard. */
  const due = useMemo(() => (loading && !you ? expectedHoldingsCard(holdings, span, labels) : null), [loading, you, holdings, span, labels]);

  if (holdings.length === 0) return null;
  const shown: CardView = you ? view : 'holdings';
  const market = base?.market ?? null;
  /** The page can be answered with nothing in it, so the answer itself is not a close. */
  const closesRead = Boolean(market?.indices.USD) || Object.values(read?.read ?? {}).some((series) => (series?.closes.length ?? 0) > 0);

  const switches = (
    <div className="mt-[12px] grid gap-[8px]">
      {you ? <Segmented label="What the chart draws" value={shown} onChange={setView} options={[{ value: 'you', label: labels.one }, { value: 'holdings', label: 'By holding' }]} /> : null}
      <SpanSwitch label="Period" value={span} onChange={onPeriod ?? setOwn} options={SPANS} />
    </div>
  );

  /** The small lines under the card's name or figure, one sentence to a line. */
  const under = (notes: string[]) =>
    notes.length ? (
      <p className="mt-[2px] text-xs text-ink-3">
        <Sentences plain headline={notes[0]!} lines={notes.slice(1)} />
      </p>
    ) : null;
  const keysOf = (each: HoldingsCard): ChartKey[] => [
    ...each.keys.map((key) => ({ ...key, slot: slots.get(key.name) ?? ('other' as const) })),
    ...(each.indexKey ? [{ ...each.indexKey, slot: 'index' as const }] : []),
  ];
  // The days are said over the picture; this says whose closes they are.
  const source = <p className="mt-[8px] text-xs text-ink-3">Daily closes: Yahoo Finance</p>;

  let head = <h2 className={kitLabelClass}>{shown === 'you' && span === 'Bought' ? labels.since : labels.period}</h2>;
  // With no chart the read card starts at its sentences, whose own 8px gap runs into the 12px. The room keeps gaps apart.
  let body = due ? (
    <div className={due.chart ? 'mt-[12px]' : 'mt-[4px]'}>
      <KeptRoom
        reading="Reading the daily prices"
        shape={
          <>
            {due.chart ? <div className="h-[200px]" /> : null}
            <ChartKeys label="Holdings in the chart" keys={keysOf(due)} />
            <Under facts={due.facts} open={due.open} />
            {source}
          </>
        }
      />
    </div>
  ) : (
    <div className="mt-[12px]">
      <ChartOutline tall={shown === 'you' ? 112 : 176} />
      <span className="sr-only">Reading the daily prices</span>
    </div>
  );

  if (due) {
    head = (
      <>
        {head}
        <div aria-hidden className="relative">
          <div className="invisible">{under(due.notes)}</div>
          <span data-skeleton className={`absolute inset-y-[4px] left-0 block w-[180px] ${SKELETON}`} />
        </div>
      </>
    );
  }

  let onLine: LineRead | null = null;
  let drawn = false;
  if (!loading && !market) {
    body = (
      <div className="mt-[12px]">
        <Under facts={[`The ${INDEX} could not be read just now.`, 'So no chart is drawn, and nothing here is a sample.']} />
      </div>
    );
  } else if (!loading && market) {
    // The whole book's figure, where there is one, leads both views: By holding changes the picture, not the figure.
    // US dollars alone as they are; with Australian dollar holdings, everything restated in Australian dollars.
    const inAud = you && !canDrawYou(holdings) ? inAustralianDollars(holdings, read!.read, market, base!.actions, market.rates ?? null) : null;
    const unrated = you && !canDrawYou(holdings) && !inAud;
    const rateLines = inAud ? rateFacts(inAud, INDEX) : [];
    // By holding draws each line in its share's own currency, so there the money is said of the figure, not of the lines.
    const figureRateLines = rateLines.length ? [...FIGURE_IN_AUD, ...rateLines.slice(1)] : [];
    const mine = !you || unrated ? null : inAud ? youCard(inAud.holdings, inAud.market, inAud.closes, inAud.actions, span, labels, 'AUD') : youCard(holdings, market, read!.read, base!.actions, span, labels);
    const each = shown === 'holdings' ? holdingsCard(holdings, market, read!.read, span, labels) : null;
    const figure = mine?.head;
    // The figure keeps its own words over either picture: the days it covers and how much of the book it is for. What
    // the lines are is said with them, unless the figure's words have said it.
    const notes = figure?.value ? figure.notes : each ? each.notes : (figure?.notes ?? []);
    const ofLines = each && notes !== each.notes ? each.notes.filter((note) => !notes.includes(note)) : [];
    const overLines = figure?.value ? mine!.overLines : [];
    head = (
      <>
        {figure?.value ? (
          <HeadlineFigure label={figure.label} value={figure.value} change={figure.change} tone={figure.tone} />
        ) : (
          <h2 className={kitLabelClass}>{(each ? null : figure?.label) ?? labels.period}</h2>
        )}
        {under(notes)}
      </>
    );
    if (each) {
      body = (
        <div className="mt-[12px]">
          {ofLines.length ? <div className="mb-[8px]">{under(ofLines)}</div> : null}
          {each.chart ? (
            <LinesChart
              lines={each.chart.lines.map((line) => ({ ...line, slot: slots.get(line.name) ?? 'other' }))}
              index={each.chart.index ?? undefined}
              days={each.chart.days}
              label={each.chart.label}
            />
          ) : null}
          <ChartKeys label="Holdings in the chart" keys={keysOf(each)} />
          <Under facts={[...overLines, ...each.facts, ...(figure?.value ? figureRateLines : []), ...(unrated ? [NO_RATES] : [])]} open={plain ? [] : figure?.value ? [...new Set([...each.open, ...mine!.open])] : each.open} />
        </div>
      );
    } else if (!mine) {
      // The one line needs each day's rate. None is filled in: the reason is said in the line's place.
      body = (
        <div className="mt-[12px]">
          <Under facts={plain ? [NO_RATES] : [NO_RATES, 'By holding still has a line for each one.']} />
        </div>
      );
    } else {
      const card = mine;
      drawn = Boolean(card.chart);
      onLine = card.chart ? onYourLine({ holdings, sales: base!.sales, actions: base!.actions, line: card.chart }) : null;
      const pins = onLine?.pins ?? [];
      body = (
        <div className="mt-[12px]">
          {card.chart ? <AgainstIndexChart own={card.chart.own} index={card.chart.index} days={card.chart.days} label={card.chart.label} pins={pins} openPin={pin?.span === span ? pin.place : null} onPin={(place) => setPin(place === null ? null : { span, place })} /> : null}
          <ChartKeys label="Lines in the chart" keys={card.indexKey ? [{ ...card.indexKey, slot: 'index' }] : []} />
          <PinKeys label="Marks on the line" kinds={pins.flatMap(({ kind }) => (kind ? [kind] : []))} />
          <Under facts={[...card.facts, ...(card.chart ? rateLines : [])]} open={plain ? [] : card.open} />
        </div>
      );
    }
  }

  return (
    <>
      <section className="terminal-panel rounded-panel p-4" aria-label={labels.period} aria-busy={loading || undefined} data-against-index={shown}>
        {head}
        {plain ? null : switches}
        {body}
        {/* Nothing read, nothing named. */}
        {!loading && market && closesRead ? source : null}
      </section>
      <TellDrawn drawn={drawn} tell={onDrawn} />
      {onLine && !plain ? <OnYourLine read={onLine} onOpen={onOpen} hrefOf={hrefOf} /> : null}
    </>
  );
}
