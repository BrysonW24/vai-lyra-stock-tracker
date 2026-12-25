'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { HeadlineFigure, ListCard, PlainRow, TextAction } from '@/components/ScreenKit';
import { CandleGuide, CandleKeys, CandlesChart } from '@/components/ScreenKitCandles';
import { Sentences } from '@/components/Sentences';
import { SpanSwitch } from '@/components/ScreenKitForms';
import { writtenDay } from '@/lib/local-day';
import { currencyWord } from '@/lib/money-named';
import { changeWords, markWords, priceMarks, priceWords, sharesWords, type Candles, type CandleSlot, type CandleView } from './candles';
import type { Span } from './how-it-is-doing';

type Read = Extract<Candles, { status: 'read' }>;

const closeWord = (slot: CandleSlot) => (slot.soFar ? 'Latest' : 'Closed');

/** One bar in a sentence, for a reader who cannot see it. */
function heard(slot: CandleSlot, currency: string): string {
  const money = (value: number) => priceWords(value, currency);
  const figures = slot.range ? `opened ${money(slot.range.open)}, highest ${money(slot.range.high)}, lowest ${money(slot.range.low)}, ` : 'no bar, ';
  return `${slot.name}: ${figures}${closeWord(slot).toLowerCase()} ${money(slot.close)}`;
}

/** The candles in place of the line, inside the How it is doing card (mockups/chart-candles-v3.html, frames 1 and 2). */
export function CandlesBody({ symbol, candles, view, onSpan, chosen, onChoose, reading, onReading }: {
  symbol: string;
  candles: Read;
  view: CandleView;
  onSpan: (span: Span) => void;
  chosen: number | null;
  onChoose: (place: number) => void;
  /** Whether How to read one is open, on a phone. */
  reading: boolean;
  onReading: () => void;
}) {
  const ranges = view.slots.flatMap((slot) => (slot.range ? [slot.range] : []));
  // A place with no bar still has a close to point at, so the scale holds that too.
  const closes = view.slots.map((slot) => slot.close);
  const marks = priceMarks(Math.min(...closes, ...ranges.map((range) => range.low)), Math.max(...closes, ...ranges.map((range) => range.high)));
  const higher = view.slots.filter((slot) => slot.range && slot.close > slot.range.open).length;
  const lower = view.slots.filter((slot) => slot.range && slot.close < slot.range.open).length;
  const newest = view.slots[view.slots.length - 1]!;
  const known = /^[A-Z]{3}$/.test(candles.currency);
  return (
    <>
      <HeadlineFigure label={known ? 'Price' : `Price, in ${currencyWord(candles.currency)}`} value={candles.price} change={candles.change?.text} tone={candles.change?.tone} note={view.note} />
      {candles.views.length > 1 ? <SpanSwitch label="How far back" value={view.span} onChange={onSpan} options={candles.views.map((option) => ({ value: option.span, label: option.span }))} /> : null}
      <CandlesChart
        bars={view.slots.map((slot) => ({ range: slot.range, close: slot.close, shares: slot.shares, name: slot.name, says: `${closeWord(slot)} ${priceWords(slot.close, 'unknown')}`, heard: heard(slot, candles.currency) }))}
        marks={marks}
        markWords={(mark) => markWords(mark, marks)}
        days={view.days}
        label={`${symbol}, one bar a ${view.each}: ${higher} ended higher and ${lower} ended lower.`}
        chosen={chosen}
        onChoose={onChoose}
        pins={view.pins}
        sharesWords={sharesWords}
      />
      <CandleKeys number={view.pins[0]?.number} numberName="Its row under What is new" />
      {view.missing ? <p className="text-small text-ink-2">{view.missing}</p> : null}
      <div className="lg:hidden">
        <TextAction label={reading ? 'Hide how to read one' : 'How to read one'} onClick={onReading} />
      </div>
      <p className="text-xs text-ink-3">
        Yahoo Finance daily prices, to {writtenDay(candles.through)}
        {newest.soFar ? <span className="block">The last bar is the {view.each} so far.</span> : null}
      </p>
    </>
  );
}

/** Under the chart: the bar that was pressed, in full, and How to read one. Side by side on a laptop, where the guide is always open. */
export function CandleDetails({ candles, view, chosen, reading, onLine }: { candles: Read; view: CandleView; chosen: number | null; reading: boolean; /** Left out for a stock too new to have a line. */ onLine?: () => void }) {
  const slot = chosen === null ? undefined : view.slots[chosen];
  const pin = slot && view.pins.find((candidate) => candidate.at === chosen);
  const money = (value: number) => priceWords(value, candles.currency);
  const change = slot?.change == null ? null : changeWords(slot.change);
  return (
    <div className={`gap-[12px] lg:items-start ${slot ? 'grid lg:grid-cols-2' : reading ? 'grid' : 'hidden lg:grid'}`}>
      {slot ? (
        <div data-testid="candle-day" className="min-w-0">
          <ListCard title={slot.name} foot={[...(slot.range ? [] : ['Its open, high and low did not come, so it has no bar.']), 'Yahoo Finance daily prices']}>
            {slot.range ? (
              <>
                <PlainRow tall name="Opened" value={money(slot.range.open)} />
                <PlainRow tall name="Highest" value={money(slot.range.high)} />
                <PlainRow tall name="Lowest" value={money(slot.range.low)} />
              </>
            ) : null}
            <PlainRow tall name={closeWord(slot)} value={money(slot.close)} valueNote={change ? `${change.text} ${view.each === 'day' ? 'on the day' : 'in the week'}` : undefined} valueNoteTone={change?.tone} />
            {slot.shares === null ? null : <PlainRow tall name="Shares traded" second={view.usual ? `${view.usual.label}: ${sharesWords(view.usual.shares)}` : undefined} value={sharesWords(slot.shares)} />}
            {pin ? <PlainRow tall number={pin.number} name={pin.title} second={pin.detail} /> : null}
          </ListCard>
        </div>
      ) : null}
      <div className={`min-w-0 gap-[12px] ${reading ? 'grid' : 'hidden lg:grid'}`}>
        <section aria-label="How to read one" className="terminal-panel grid gap-[8px] rounded-panel p-[16px]">
          <h2 className="text-body font-[650] text-ink">How to read one</h2>
          <p className="text-sub text-ink-2">
            <Sentences plain headline="The box runs from open to close." lines={['The thin lines reach the highest and lowest price.']} />
          </p>
          <CandleGuide />
          <p className="text-sub text-ink-2">
            <Sentences plain headline="Labels are for the day it rose." lines={['On a fall, open is at the top.']} />
          </p>
        </section>
        {onLine ? (
          <div className="lg:hidden">
            <ListCard label="Line or candles">
              <PlainRow tall chevron name="Back to the plain line" second="Lyra remembers your choice" onClick={onLine} />
            </ListCard>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** The source did not answer for the day bars. A failed read is never kept, so asking again reads it again. */
export function CandlesUnread({ symbol }: { symbol: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div role="status" className="grid justify-items-start gap-[4px]">
      <p className="text-body font-semibold text-ink">Prices for {symbol} did not load.</p>
      <p className="text-sub text-ink-2">Nothing is shown in its place.</p>
      <TextAction label={pending ? 'Trying again' : 'Try again'} disabled={pending} onClick={() => startTransition(() => router.refresh())} />
    </div>
  );
}
