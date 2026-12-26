import { GroupLabel, PlainRow, TickerRow } from '@/components/ScreenKit';
import type { IdeaAnswer } from '@/lib/ai/idea-question';

/** "+0.7% on Wednesday" as "+0.7% Wed": at 320 the long day left too little room for the ticker. An older day keeps its date. */
const besideAName = (move: string) => move.replace(/ on (\w{3})\w*day$/, ' $1').replace(/ on /, ' ');

/**
 * The rows of an answer about one name (mockups/v3-review/ai-and-loop, rows 3 and 5): the name with its price and move,
 * then what speaks for it and against it, each with its source. For an `AnswerCard`'s `rows`, so it is list items.
 */
export function IdeaEvidence({ idea }: { idea: IdeaAnswer }) {
  return (
    <>
      <TickerRow symbol={idea.symbol} company={idea.company} value={idea.price} sub={besideAName(idea.move.text)} subTone={idea.move.tone} />
      {idea.groups.map(({ label, lines }) => (
        <li key={label} className="pt-[12px]">
          <GroupLabel>{label}</GroupLabel>
          <ul aria-label={label}>
            {lines.map(({ fact, source }) => <PlainRow key={fact} name={fact} second={source} />)}
          </ul>
        </li>
      ))}
    </>
  );
}
