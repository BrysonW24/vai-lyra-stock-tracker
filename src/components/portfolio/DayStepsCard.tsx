import { StepBars, StepsCard } from '@/components/charts/StepBars';
import { daySteps } from '@/lib/day-steps';
import { AskAboutAtFoot } from '@/components/chat/AskAbout';
import type { CardAsk } from '@/lib/launcher-events';
import type { DayParts } from '@/lib/portfolio-figures';

/** What moved your day (chart-waterfall-v3.html): one step a holding, down to the day's figure. One card a currency. */
export function DayStepsCard({ days, ask }: { days: DayParts[]; ask?: (card: string, pushes: DayParts['pushes']) => CardAsk | null }) {
  return days.map(({ figure, pushes }) => {
    const day = daySteps(figure, pushes, days.length > 1);
    return day ? (
      <StepsCard key={figure.currency} label={day.label} figure={day.figure} tone={day.tone} second={day.second} secondTone={figure.pct === null ? undefined : day.tone} notes={day.notes}>
        <StepBars rows={day.rows} label="What moved your day" />
        <AskAboutAtFoot padded ask={ask?.(day.label, pushes) ?? null} />
      </StepsCard>
    ) : null;
  });
}
