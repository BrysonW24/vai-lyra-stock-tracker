import { ListCard, PlainRow } from '@/components/ScreenKit';
import { SCORE_BANDS_SENTENCE } from '@/lib/score-bands';

/** The words Lyra uses everywhere, each meaning one sentence so it reads as one line under its term. */
const TERMS = [
  {
    term: 'Score',
    meaning: 'A number from 0 to 100 that measures how closely the latest data fits the setup Lyra tracks.',
  },
  {
    term: 'Band',
    meaning: `A named range of scores: ${SCORE_BANDS_SENTENCE}`,
  },
  {
    term: 'Level',
    meaning: 'A price you set to compare with the latest available price for a name you watch.',
  },
  {
    term: 'Reading',
    meaning: 'What Lyra observed from the available data at a stated time; a newer reading can change.',
  },
] as const;

/** How many terms the glossary holds, for the row that opens it. */
export const GLOSSARY_TERM_COUNT = TERMS.length;

/** The glossary (learn-glossary.html): one row per term, its meaning under it. */
export function LyraGlossary() {
  return (
    <ListCard label="Lyra glossary">
      {TERMS.map(({ term, meaning }) => (
        <PlainRow key={term} name={term} second={meaning} />
      ))}
    </ListCard>
  );
}
