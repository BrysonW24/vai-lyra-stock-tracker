'use client';

import { useEffect, useState } from 'react';
import { StepBars, StepsCard } from '@/components/charts/StepBars';
import { daySteps } from '@/lib/day-steps';
import { AskAboutAtFoot } from '@/components/chat/AskAbout';
import type { CardAsk } from '@/lib/launcher-events';
import { INDEX_SOURCE, indexDay } from '@/components/portfolio/index-day';
import type { DayParts } from '@/lib/portfolio-figures';
import { requestPortfolioFrame, type FrameMarket } from '@/lib/request-portfolio-frame';

/** Held in the line's place while the index is read. With the source under it, the card keeps its height once the move is in. */
const READING = { line: 'Reading the S&P 500', source: INDEX_SOURCE };

/**
 * What moved your portfolio on the day (chart-waterfall-v3.html, with the title and the index's move of
 * portfolio-v3.html frame 1e): one step a holding, down to the day's figure. One card a currency.
 * The S&P 500's move is said once, on the first card, with its own day and source.
 * `ask` gives the card's last row, "Ask about this", from the card's title as the reader sees it.
 */
export function DayStepsCard({ days, now, ask }: { days: DayParts[]; now?: Date; ask?: (card: string, pushes: DayParts['pushes']) => CardAsk | null }) {
  // Undefined until the read ends; null when it failed. The same read as the first card's, kept for five minutes.
  const [market, setMarket] = useState<FrameMarket | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    requestPortfolioFrame().then((read) => {
      if (live) setMarket(read);
    });
    return () => {
      live = false;
    };
  }, []);

  let said = false;
  return days.map(({ figure, pushes }) => {
    const day = daySteps(figure, pushes, days.length > 1);
    if (!day) return null;
    const index = said ? null : market === undefined ? READING : indexDay(market?.indices.USD, figure.when, figure.currency, now);
    said = true;
    const notes = index ? [...day.notes, index.line, ...(index.source ? [index.source] : [])] : day.notes;
    return (
      <StepsCard key={figure.currency} label={day.label} figure={day.figure} tone={day.tone} second={day.second} secondTone={figure.pct === null ? undefined : day.tone} notes={notes}>
        <StepBars rows={day.rows} label="What moved your day" />
        <AskAboutAtFoot padded ask={ask?.(day.label, pushes) ?? null} />
      </StepsCard>
    );
  });
}
