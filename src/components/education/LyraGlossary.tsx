import { SCORE_BANDS_SENTENCE } from '@/lib/score-bands';

const TERMS = [
  {
    term: 'Score',
    meaning: 'A number from 0 to 100 that measures how closely the latest data fits the setup Lyra tracks.',
  },
  {
    term: 'Band',
    meaning: `A named range of scores. ${SCORE_BANDS_SENTENCE}`,
  },
  {
    term: 'Level',
    meaning: 'A price you set to compare with the latest available price for a name you watch.',
  },
  {
    term: 'Reading',
    meaning: 'What Lyra observed from the available data at a stated time. A newer reading can change.',
  },
] as const;

/** How many terms the glossary holds, for the row that opens it. */
export const GLOSSARY_TERM_COUNT = TERMS.length;

/**
 * `inRow` is for the Learn page, where the glossary sits inside a row that opens and that row already
 * names it: no card of its own, and the heading kept for screen readers only.
 */
export function LyraGlossary({ inRow = false }: { inRow?: boolean }) {
  return (
    <section
      id="glossary"
      className={`scroll-mt-24 space-y-3 ${inRow ? 'pt-1' : 'terminal-panel rounded-panel p-4'}`}
      aria-labelledby="lyra-glossary-title"
    >
      <h2 id="lyra-glossary-title" className={inRow ? 'sr-only' : 'text-lg font-semibold text-ink'}>Lyra glossary</h2>
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
        {TERMS.map(({ term, meaning }) => (
          <div key={term} className="min-w-0">
            <dt className="font-semibold text-ink">{term}</dt>
            <dd className="text-sm leading-relaxed text-ink-2">{meaning}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
