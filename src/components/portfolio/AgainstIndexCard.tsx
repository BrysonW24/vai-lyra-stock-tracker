'use client';

import { useState } from 'react';
import { HeadlineFigure, RowActions, TextAction, kitLabelClass } from '@/components/ScreenKit';
import { AgainstIndexChart, ChartKeys, ChartOutline, LinesChart, type ChartKey } from '@/components/ScreenKitCharts';
import { Segmented } from '@/components/ScreenKitForms';
import { Sentences } from '@/components/Sentences';
import type { BookLines } from '@/components/portfolio/useBookLines';
import { canDrawYou, firstView, holdingsCard, YOUR_LABELS, youCard, type CardLabels, type CardView } from '@/lib/portfolio-first-card';
import type { LineSpan } from '@/lib/portfolio-lines';
import { addPurchaseDateHref } from '@/lib/portfolio-totals';
import type { PortfolioHolding } from '@/types/scanner';

const SPANS: Array<{ value: LineSpan; label: string }> = [
  { value: '1W', label: '1W' },
  { value: '1M', label: '1M' },
  { value: '1Y', label: '1Y' },
  { value: 'Bought', label: 'Since bought' },
];
const INDEX = 'S&P 500';
/** A broker file can leave thirty holdings without a date: the sentence counts them, and the first few can be opened from here. */
const LINKS = 3;

/** The lines under a picture, one sentence to a line, and the holdings a reader can open to add what is missing. */
function Under({ facts, open = [] }: { facts: string[]; open?: string[] }) {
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
              <TextAction key={symbol} href={addPurchaseDateHref(symbol)} label={`Open ${symbol}`} ariaLabel={`Open ${symbol} to add its purchase date`} />
            ))}
          </RowActions>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Portfolio's first card, as portfolio-v3.html draws it (approved by the founder, 24 Dec 2026): your holdings
 * against the S&P 500 as a picture, as one line or a line for each holding, over a week, a month, a year or
 * since you bought. What it says and draws is worked out in `@/lib/portfolio-first-card`; this places kit pieces.
 *
 * A book with holdings outside US dollars has no "You" view: one figure against a US index needs each day's
 * exchange rate, which is not read yet. The card then shows a line for each holding and says nothing of the rest.
 */
export function AgainstIndexCard({ holdings, lines, labels = YOUR_LABELS }: {
  holdings: PortfolioHolding[];
  /** The page's period and the reads behind its charts (`useBookLines`), shared with the pictures under this one. */
  lines: BookLines;
  /** What the card calls these holdings. Yours unless said otherwise, such as a sample's. */
  labels?: CardLabels;
}) {
  const you = canDrawYou(holdings);
  const [view, setView] = useState<CardView>(() => firstView(holdings));
  const { span, setSpan, market, actions, closes, loading, slots } = lines;

  if (holdings.length === 0) return null;
  const shown: CardView = you ? view : 'holdings';

  const switches = (
    <div className="mt-[12px] grid gap-[8px]">
      {you ? <Segmented label="What the chart draws" value={shown} onChange={setView} options={[{ value: 'you', label: labels.one }, { value: 'holdings', label: 'By holding' }]} /> : null}
      <Segmented label="Period" value={span} onChange={setSpan} options={SPANS} />
    </div>
  );

  /** The small lines under the card's name or figure, one sentence to a line. */
  const under = (notes: string[]) =>
    notes.length ? (
      <p className="mt-[2px] text-xs text-ink-3">
        <Sentences plain headline={notes[0]!} lines={notes.slice(1)} />
      </p>
    ) : null;
  let head = <h2 className={kitLabelClass}>{shown === 'you' && span === 'Bought' ? labels.since : labels.period}</h2>;
  let body = (
    <div className="mt-[12px]">
      <ChartOutline tall={shown === 'you' ? 112 : 176} />
      <span className="sr-only">Reading the daily prices</span>
    </div>
  );

  if (!loading && !market) {
    body = (
      <div className="mt-[12px]">
        <Under facts={[`The ${INDEX} could not be read just now.`, 'So no chart is drawn, and nothing here is a sample.']} />
      </div>
    );
  } else if (!loading && market) {
    // The whole book's figure, where there is one, leads both views: By holding changes the picture, not the figure.
    const mine = you ? youCard(holdings, market, closes, actions, span, labels) : null;
    const each = shown === 'holdings' ? holdingsCard(holdings, market, closes, span) : null;
    const notes = each ? each.notes : mine!.head.notes;
    const figure = mine?.head;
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
      const keys: ChartKey[] = [
        ...each.keys.map((key) => ({ ...key, slot: slots.get(key.name) ?? ('other' as const) })),
        ...(each.indexKey ? [{ ...each.indexKey, slot: 'index' as const }] : []),
      ];
      body = (
        <div className="mt-[12px]">
          {each.chart ? (
            <LinesChart
              lines={each.chart.lines.map((line) => ({ ...line, slot: slots.get(line.name) ?? 'other' }))}
              index={each.chart.index ?? undefined}
              days={each.chart.days}
              label={each.chart.label}
            />
          ) : null}
          <ChartKeys label="Holdings in the chart" keys={keys} />
          <Under facts={each.facts} open={each.open} />
        </div>
      );
    } else {
      const card = mine!;
      body = (
        <div className="mt-[12px]">
          {card.chart ? <AgainstIndexChart own={card.chart.own} index={card.chart.index} days={card.chart.days} label={card.chart.label} /> : null}
          <ChartKeys label="Lines in the chart" keys={card.indexKey ? [{ ...card.indexKey, slot: 'index' }] : []} />
          <Under facts={card.facts} open={card.open} />
        </div>
      );
    }
  }

  return (
    <section className="terminal-panel rounded-panel p-4" aria-label={labels.period} aria-busy={loading || undefined} data-against-index={shown}>
      {head}
      {switches}
      {body}
    </section>
  );
}
