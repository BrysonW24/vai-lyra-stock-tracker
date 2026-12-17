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

/**
 * What each fixed step asks, as the other ways a reader asks it. A step whose question the reader has
 * just asked in other words is dropped and the next one taken ("Which names are strongest today?" is
 * already "Which names are strong setups right now?"). `{name}` stands for the step's ticker.
 */
const ASKS: Array<[RegExp, (name: string) => RegExp]> = [
  [/^Which names are strong setups/, () => /\b(?:which|what|any)\b[^?]*\b(?:strong(?:est)?|best|top)\b/i],
  [/^What does the market look like/, () => /\b(?:markets?(?! cap)|indices|s&p|nasdaq)\b/i],
  [/^What does the score mean/, () => /\bscor(?:e|es|ing)\b.*\b(?:mean|means|meaning|work|works|worked out|calculated)\b|\bwhat is (?:the |a |lyra['\u2019]s )?score\b/i],
  // Only the scan's own words: "how is NVDA doing today?" asks about the day, which the scan's read answers in turn.
  [/^How does the scan read /, (name) => new RegExp(String.raw`\b${name}\b.*\b(?:read|reads|reading|scores?|scoring|setup|signal|scan)\b|\b(?:read|reading|scores?|scoring|setup|signal|scan)\b.*\b${name}\b`, 'i')],
  [/^What does \S+ do\b/, (name) => new RegExp(String.raw`\b(?:what (?:does|do) ${name} (?:do|make|sell)|who is ${name}|tell me about ${name}|what (?:company|business) is ${name})\b`, 'i')],
];

/** True when `step` asks what `question` already asked, in other words. */
export function asksAgain(step: NextStep, question: string): boolean {
  if (!question.trim()) return false;
  if (same(step.text) === same(question)) return true;
  const name = (step.symbol ?? '').replace(/[.^$*+?()[\]{}|\\]/g, '\\$&');
  return ASKS.some(([text, asked]) => text.test(step.text) && (asked.length === 0 || name !== '') && asked(name).test(question));
}

/**
 * The names an answer gives that got no name row, and why, as one sentence made by code: never a name
 * in the text with no row and no reason. `over` were past the row limit; `unscored` have no score.
 */
export function rowsNote(over: string[], unscored: string[], shown: number): string | null {
  const list = (names: string[]) => (names.length === 1 ? names[0]! : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
  const verb = (names: string[]) => (names.length === 1 ? 'has' : 'have');
  const parts = [
    over.length ? `The name rows show the first ${shown} names, so ${list(over)} ${verb(over)} none.` : '',
    unscored.length ? `${list(unscored)} ${verb(unscored)} no name row because the scan has no score for ${unscored.length === 1 ? 'it' : 'them'} yet.` : '',
  ].filter(Boolean);
  return parts.length ? parts.join('\n') : null;
}

/** At most `limit` steps: the name just asked about first, then one per source. Changes turn by turn. */
export function nextSteps(input: NextStepsInput, limit = 3): NextStep[] {
  const asked = (input.asked ?? []).map(same);
  const turn = asked.length;
  const remembered = input.facts.flatMap((fact) => namedIn(fact, new Set([...(input.scanned ?? []), ...input.holdings, ...input.watching])));
  const known = new Set([...(input.scanned ?? []), ...input.holdings, ...input.watching, ...input.noticed, ...remembered]);
  const mentioned = namedIn(input.asked?.at(-1) ?? '', known);
  const out: NextStep[] = [];
  const used = new Set<string>();

  const just = input.asked?.at(-1) ?? '';
  const add = (step: NextStep) => {
    if (out.length >= limit || asked.includes(same(step.text)) || asksAgain(step, just)) return false;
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
