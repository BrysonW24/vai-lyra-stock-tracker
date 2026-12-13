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

export function LyraGlossary() {
  return (
    <section id="glossary" className="terminal-panel scroll-mt-24 space-y-3 rounded-panel p-4" aria-labelledby="lyra-glossary-title">
      <h2 id="lyra-glossary-title" className="text-lg font-semibold text-ink">Lyra glossary</h2>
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
