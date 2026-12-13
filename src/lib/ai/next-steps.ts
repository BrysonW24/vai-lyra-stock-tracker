/**
 * The two or three next things a reader can tap under an answer, and when the chat opens (AI agents,
 * step 1). Chosen by code from what they hold, watch, follow, asked about and told Lyra to remember;
 * no model writes them. Every one is a question about facts - never whether to buy, sell or hold. Pure.
 */

/** Where the step came from, so a screen can say why it is offered. */
export type NextStepSource = 'question' | 'holding' | 'watchlist' | 'noticed' | 'memory' | 'subject' | 'scan';

export interface NextStep {
  /** Sent as the reader's own message when tapped. */
  text: string;
  from: NextStepSource;
  /** The ticker the step is about, where it is about one. */
  symbol?: string;
}

export interface ReaderInterests {
  holdings: string[];
  watching: string[];
  /** Tickers they have been asking about (preference profile, 30 days; off when learning is off). */
  noticed: string[];
  /** The sentences they asked Lyra to remember. Read for names only, never repeated. */
  facts: string[];
  /** Preference subject ids. */
  subjects: string[];
}

export const NO_INTERESTS: ReaderInterests = { holdings: [], watching: [], noticed: [], facts: [], subjects: [] };

const SUBJECT_WORDS: Record<string, string> = {
  'agi-infrastructure': 'AI infrastructure',
  semiconductors: 'semiconductors',
  'power-grid': 'the power grid',
  'nuclear-uranium': 'nuclear and uranium',
  'fusion-energy': 'fusion energy',
  'critical-minerals': 'critical minerals',
  'robotics-automation': 'robotics',
  'quantum-computing': 'quantum computing',
  'space-economy': 'space',
  'defence-drones': 'defence and drones',
  cybersecurity: 'cybersecurity',
  ipo: 'new listings',
  venture: 'venture funding',
  government: 'government contracts',
  small_cap: 'small companies',
  macro: 'the economy',
  crypto: 'crypto',
};

/** Tickers written in capitals in `text` that are in `known`. One letter is too likely to be a word. */
export function namedIn(text: string, known: ReadonlySet<string>): string[] {
  const words = text.match(/\b[A-Z][A-Z0-9]{1,5}(?:\.[A-Z]{1,3})?\b/g) ?? [];
  return [...new Set(words.filter((word) => known.has(word)))];
}

export interface NextStepsInput extends ReaderInterests {
  /** The reader's messages so far, oldest first; the last is the one just answered. None on opening. */
  asked?: string[];
  /** Tickers the scan covers, so a name in the question is recognised. */
  scanned?: string[];
  /** False when no model answers: a general question would only bring the same figures back. */
  general?: boolean;
}

const same = (text: string) => text.trim().toLowerCase().replace(/[?.!\s]+$/, '');

/** At most `limit` steps: the name just asked about first, then one per source. Changes turn by turn. */
export function nextSteps(input: NextStepsInput, limit = 3): NextStep[] {
  const asked = (input.asked ?? []).map(same);
  const turn = asked.length;
  const remembered = input.facts.flatMap((fact) => namedIn(fact, new Set([...(input.scanned ?? []), ...input.holdings, ...input.watching])));
  const known = new Set([...(input.scanned ?? []), ...input.holdings, ...input.watching, ...input.noticed, ...remembered]);
  const mentioned = namedIn(input.asked?.at(-1) ?? '', known);
  const out: NextStep[] = [];
  const used = new Set<string>();

  const add = (step: NextStep) => {
    if (out.length >= limit || asked.includes(same(step.text))) return false;
    if (out.some((other) => other.text === step.text) || (step.symbol && used.has(step.symbol))) return false;
    if (step.symbol) used.add(step.symbol);
    out.push(step);
    return true;
  };
  // One from each list, starting further along each turn so the same name is not offered every time.
  const one = (names: string[], from: NextStepSource, text: (name: string) => string) => {
    const unsaid = names.filter((name) => !mentioned.includes(name) && !used.has(name));
    for (let i = 0; i < unsaid.length; i += 1) {
      const symbol = unsaid[(turn + i) % unsaid.length];
      if (add({ text: text(symbol), from, symbol })) return;
    }
  };

  const named = mentioned[0];
  if (named && !add({ text: `How does the scan read ${named}?`, from: 'question', symbol: named })) add({ text: `What does ${named} do?`, from: 'question', symbol: named });
  one(input.holdings, 'holding', (name) => `How does the scan read ${name}, which I hold?`);
  one(input.watching, 'watchlist', (name) => `How is ${name} on my watchlist reading?`);
  one(input.noticed, 'noticed', (name) => `What has changed on ${name}?`);
  one(remembered, 'memory', (name) => `What has changed on ${name}?`);

  const subjects = input.subjects.map((id) => SUBJECT_WORDS[id]).filter(Boolean);
  if (subjects.length) add({ text: `What is the scan showing in ${subjects[turn % subjects.length]}?`, from: 'subject' });
  if (input.holdings.length > 1) add({ text: 'Which of my holdings has the weakest setup?', from: 'holding' });
  if (input.general !== false) {
    add({ text: 'Which names are strong setups right now?', from: 'scan' });
    add({ text: 'What does the market look like today?', from: 'scan' });
    add({ text: 'What does the score mean?', from: 'scan' });
  }
  return out;
}
