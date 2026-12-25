'use client';

import { useState } from 'react';
import { HeadlineFigure, SourceLine } from '@/components/ScreenKit';
import { SpanSwitch } from '@/components/ScreenKitForms';
import { dayLabel } from '@/lib/local-day';
import { closesTo, held, holdingWords, threeWeeksBefore, type HoldingUp, type Span } from '@/lib/market/turning';

const SPANS: Array<{ value: Span; label: string }> = [{ value: '1M', label: '1M' }, { value: '6M', label: '6M' }, { value: '1Y', label: '1Y' }];
const MARKS = [100, 75, 50, 25, 0];
/** "24 Jun": the weekday is dropped at the foot of a chart. */
const footDay = (day: string) => dayLabel(day).replace(/^\S+ /, '');

/** How many of the names Lyra scans closed above their own 50-day average, over time (chart-options-4-5-6, option 4). */
export function HoldingUpCard({ holding, sample = false }: { holding: HoldingUp; sample?: boolean }) {
  const [span, setSpan] = useState<Span>('6M');
  const { names, days } = holding;
  const [day, above, of] = days.at(-1)!;
  const before = threeWeeksBefore(days);
  const line = held(days, span);
  const path = line.map(({ x, share }, i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${(100 - share).toFixed(1)}`).join(' ');
  const middle = line.reduce((best, one) => (Math.abs(one.x - 50) < Math.abs(best.x - 50) ? one : best));
  const short = names - of;
  return (
    <section aria-label="How many are holding up" data-holding-up className="terminal-panel grid min-w-0 gap-[12px] rounded-panel p-[16px]">
      <div>
        <h2 className="text-body font-[650] text-ink">How many are holding up</h2>
        <p className="text-sub text-ink-2">{`Share of the ${names} scanned names above their own 50-day average`}</p>
      </div>
      <p className="text-body font-semibold text-ink">{holdingWords(days)}</p>
      <HeadlineFigure label="Above their 50-day average" value={`${above} of ${of}`} note={before ? `Three weeks ago: ${before[1]} of ${before[2]}` : undefined} />
      <SpanSwitch label="Time shown" value={span} onChange={setSpan} options={SPANS} />
      <div className="pb-[24px] pr-[40px] pt-[8px]">
        <div className="relative h-[120px]">
          <svg
            role="img"
            aria-label={`Share above their 50-day average, ${footDay(line[0]!.day)} to ${footDay(day)}: from ${Math.round(line[0]!.share)}% to ${Math.round(line.at(-1)!.share)}%`}
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full overflow-visible"
          >
            {MARKS.map((mark) => (
              <line key={mark} x1="0" x2="100" y1={100 - mark} y2={100 - mark} className={mark === 50 ? 'stroke-ink-3' : 'stroke-line'} strokeWidth={1} strokeDasharray={mark === 50 ? '6 4' : undefined} vectorEffect="non-scaling-stroke" />
            ))}
            <path d={`${path} L100 100 L0 100 Z`} className="fill-series-1/10" />
            <path data-line d={path} fill="none" className="stroke-series-1" strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
          <span aria-hidden className="absolute left-full h-[12px] w-[12px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-panel bg-series-1" style={{ top: `${100 - line.at(-1)!.share}%` }} />
          {MARKS.map((mark) => (
            <span key={mark} aria-hidden className="absolute left-full -translate-y-1/2 pl-[10px] text-small tabular-nums text-ink-3" style={{ top: `${100 - mark}%` }}>{mark === 50 ? 'Half' : `${mark}%`}</span>
          ))}
          <span aria-hidden className="absolute left-0 top-full whitespace-nowrap pt-[6px] text-small text-ink-3">{footDay(line[0]!.day)}</span>
          {middle.x > 30 && middle.x < 70 ? <span aria-hidden className="absolute top-full -translate-x-1/2 whitespace-nowrap pt-[6px] text-small text-ink-3" style={{ left: `${middle.x}%` }}>{footDay(middle.day)}</span> : null}
          <span aria-hidden className="absolute left-full top-full -translate-x-1/2 whitespace-nowrap pt-[6px] text-small text-ink-3">{footDay(day)}</span>
        </div>
      </div>
      <div className="text-sub text-ink-2">
        <p>It turns often and is not a signal to act.</p>
        <p>These are the names Lyra scans, not the whole market.</p>
        {short > 0 ? <p>{`${short} ${short === 1 ? 'name has' : 'names have'} too few closes to count.`}</p> : null}
      </div>
      <SourceLine words={`Prices: Yahoo Finance, ${closesTo(day)}${sample ? ' · Sample figures' : ''}`} />
    </section>
  );
}
