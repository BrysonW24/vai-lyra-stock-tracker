import { PlainRow, TickerRow } from '@/components/ScreenKit';
import { scoreFrom } from '@/components/chat/row-words';
import type { CompanyRow } from '@/lib/ai/small-company-rows';

/**
 * The small companies an answer names (mockups/ask-page-v3.html, frame 5), each led by its price and move where Lyra
 * holds one, with what could go wrong in view, never behind a tap. For an `AnswerCard`'s `rows`, so it is list items.
 */
export function CompanyRows({ companies }: { companies: readonly CompanyRow[] }) {
  return (
    <>
      {companies.map(({ symbol, company, score, scoredDay, notScanned, price, reason, risk }) => {
        const scored = typeof score === 'number' ? { fact: `Score ${Math.round(score)}`, source: scoreFrom(scoredDay) } : score === null ? { fact: 'No score yet', source: "Lyra's scan" } : null;
        return (
          <TickerRow
            key={symbol}
            symbol={symbol}
            company={company}
            value={price?.price ?? (notScanned ? 'No price held' : undefined)}
            sub={price?.move.text ?? (notScanned ? 'Not scanned' : undefined)}
            subTone={price?.move.tone}
            below={
              <ul aria-label={`About ${symbol}`}>
                {[scored, reason, risk].map((line) => line && <PlainRow key={line.fact} name={line.fact} second={line.source} />)}
              </ul>
            }
          />
        );
      })}
    </>
  );
}
