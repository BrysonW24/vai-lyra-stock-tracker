import { SCORE_BANDS_SENTENCE } from '@/lib/score-bands';

/**
 * Learn's glossary (learn-glossary.html), one source: each term with its meaning in one sentence, so
 * it reads as one line under the term. New lesson words join here as their lessons are written.
 */
export const GLOSSARY: ReadonlyArray<{ term: string; meaning: string }> = [
  { term: 'Score', meaning: 'A number from 0 to 100 that measures how closely the latest data fits the setup Lyra tracks.' },
  { term: 'Band', meaning: `A named range of scores: ${SCORE_BANDS_SENTENCE}` },
  { term: 'Level', meaning: 'A price you set to compare with the latest available price for a name you watch.' },
  { term: 'Reading', meaning: 'What Lyra observed from the available data at a stated time; a newer reading can change.' },
  // How markets fit together.
  { term: 'Global macro', meaning: 'Reading the whole economy through all its markets at once.' },
  { term: 'Intermarket analysis', meaning: 'Comparing how markets move against each other to see if they tell the same story.' },
  { term: 'Money market', meaning: 'Short-term lending, from overnight to about a year.' },
  { term: 'Liquidity', meaning: 'How much money is easily available to lend and spend.' },
  { term: 'Central bank', meaning: "The bank that sets a country's short-term interest rate and can add or drain money." },
  { term: 'Credit spread', meaning: 'The extra a riskier borrower pays over a safer one.' },
  { term: 'Volatility', meaning: 'How much prices swing, and what people pay to protect against big swings.' },
  { term: 'Positioning', meaning: 'How crowded one side of a bet has become.' },
  { term: 'Rate of change', meaning: 'How fast something is moving; its own change shows whether it is speeding up or slowing.' },
  { term: 'Cyclical groups', meaning: "Groups of shares that tend to move with the economy's growth." },
  { term: 'Defensive groups', meaning: 'Groups of shares that tend to hold up better when people are worried.' },
  { term: 'No better than usual', meaning: "What Lyra says when a signal's results have not beaten what usually happens." },
];

/** How many terms the glossary holds, for the row that opens it. */
export const GLOSSARY_TERM_COUNT = GLOSSARY.length;
