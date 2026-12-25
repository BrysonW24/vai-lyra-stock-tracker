import { PlainRow, TickerRow } from '@/components/ScreenKit';
import type { CompanyRow } from '@/lib/ai/small-company-rows';

/**
 * The small companies an answer names (mockups/ask-page-v3.html, frame 5), each with what could go wrong in view, never
 * behind a tap. For an `AnswerCard`'s `rows`, so it is list items.
 */
export function CompanyRows({ companies, dayOf }: { companies: readonly CompanyRow[]; dayOf?: (day: string | null | undefined) => string }) {
  return (
    <>
      {companies.map(({ symbol, company, score, scoredDay, notScanned, reason, risk }) => (
        <TickerRow
          key={symbol}
          symbol={symbol}
          company={company}
          score={score}
          word={false}
          value={notScanned ? 'No price held' : undefined}
          sub={notScanned ? 'Not scanned' : typeof score === 'number' ? dayOf?.(scoredDay) : undefined}
          below={
            <ul aria-label={`About ${symbol}`}>
              {[...(reason ? [reason] : []), risk].map(({ fact, source }) => <PlainRow key={fact} name={fact} second={source} />)}
            </ul>
          }
        />
      ))}
    </>
  );
}
