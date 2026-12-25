import { ChevronDown } from 'lucide-react';
import type { AnswerMade as Made } from '@/lib/ai/answer-made';

/**
 * Under an answer the AI wrote: one line saying what was not checked, then a fold with the three steps the
 * answer was made in and the whole "Not checked" list (v3 review, AI and the loop, 2). Every word is the
 * server's, worked out by code; the AI writes none of it.
 */
export function AnswerMade({ made }: { made: Made }) {
  const steps: { name: string; lines: string[] }[] = [
    { name: 'Lyra read', lines: made.read },
    { name: 'The AI chose', lines: [made.chose] },
    { name: 'Code filled the figures', lines: [made.filled] },
  ];
  return (
    <div data-answer-made className="mt-[12px] border-t border-line text-sub text-ink">
      <p className="pt-[8px] text-xs text-ink-3 [overflow-wrap:anywhere]" data-not-checked-line>Not checked: {made.notChecked[0]}</p>
      <details className="group">
        <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-[8px] font-semibold [&::-webkit-details-marker]:hidden">
          How this answer was made
          <ChevronDown aria-hidden size={16} className="shrink-0 group-open:rotate-180" />
        </summary>
        <ol className="grid gap-[12px] pb-[8px] [overflow-wrap:anywhere]">
          {steps.map((step, place) => (
            <li key={step.name} className="flex gap-[8px]">
              <span aria-hidden className="w-[16px] shrink-0 font-semibold tabular-nums text-ink-3">{place + 1}</span>
              <div className="min-w-0">
                <p className="font-semibold">{step.name}</p>
                <ul className="text-ink-2">
                  {step.lines.map((line) => <li key={line}>{line}</li>)}
                </ul>
              </div>
            </li>
          ))}
        </ol>
        <p className="font-semibold">Not checked</p>
        <ul className="pb-[8px] text-ink-2 [overflow-wrap:anywhere]" aria-label="Not checked">
          {made.notChecked.map((line) => <li key={line}>{line}</li>)}
        </ul>
      </details>
    </div>
  );
}
