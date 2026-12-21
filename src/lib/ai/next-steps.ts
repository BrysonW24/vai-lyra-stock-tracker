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
  // As in askedNames, plain AI refers to the subject. Only the company name or cashtag identifies C3.ai.
  const words = text.match(/\b[Cc]3\.[Aa][Ii]\b|\$[Aa][Ii]\b(?!\.[A-Za-z]{1,3}\b)|\b[A-Z][A-Z0-9]{1,5}(?:\.[A-Z]{1,3})?\b/g) ?? [];
  const names = new Set<string>();
  for (const word of words) {
    if (word === 'AI') continue;
    const symbol = /^(?:C3\.|\$)AI$/i.test(word) ? 'AI' : word;
    if (known.has(symbol)) names.add(symbol);
  }
  return [...names];
}

export interface NextStepsInput extends ReaderInterests {
  /** The reader's messages so far, oldest first; the last is the one just answered. None on opening. */
  asked?: string[];
  /** Tickers the scan covers, so a name in the question is recognised. */
  scanned?: string[];
  /** False when no model answers: a general question would only bring the same figures back. */
  general?: boolean;
  /** The answer the steps sit under: a step asking for what it already gave is not offered. */
  answered?: string;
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

/** A list line: "- NVDA 88", "* NVDA 88" or "1. NVDA 88". */
const LIST_LINE = /^\s*(?:[-*\u2022]|\d{1,2}[.)])\s+(\S.*)$/;
/** What a list line may say beside a name and its score and still tell the reader nothing its row does not. */
const ROW_WORDS = new Set('a and at co corp corporation has holdings inc is ltd of plc point points score scored scores scoring setup strong the today with'.split(' '));

/** A name with a row, or in the note after the rows: its company words, and the score shown there. */
export interface ListedName {
  company: string;
  score: number;
}

/**
 * True when a line gives scored names and their scores and nothing else, so their rows say all of it. A figure is
 * a name's score only when it is the score its row shows: "NVDA 12" may be days until it reports, and dropping it
 * would leave the row's 88 to be read as the days.
 */
function onlyNamesAndScores(line: string, names: ReadonlyMap<string, ListedName>): boolean {
  const symbols = namedIn(line, new Set(names.keys()));
  if (!symbols.length) return false;
  let rest = line.replace(/\bout of 100\b|\/\s*100\b/gi, ' ');
  for (const symbol of symbols) rest = rest.split(symbol).join(' ');
  const company = new Set(symbols.flatMap((symbol) => names.get(symbol)!.company.toLowerCase().match(/[a-z0-9]+/g) ?? []));
  const words = rest.toLowerCase().match(/[+$-]?\d[\d.,]*%?|[a-z]+/g) ?? [];
  const other = words.filter((word) => !ROW_WORDS.has(word) && !company.has(word));
  // No figure at all, or one plain figure for each name in turn. A change, a price or a percent is news the row does not carry.
  if (!other.length) return true;
  return other.length === symbols.length && other.every((word, i) => /^\d{1,3}$/.test(word) && Number(word) === Math.round(names.get(symbols[i])!.score));
}

/** The line before a dropped list, when words still follow it: "The strongest are:" cannot run on to them. */
function leadWithoutList(lead: string): string | null {
  if (!/:\W*$/.test(lead)) return lead;
  if (/\b(?:include|includes|included|like|as|follow|follows|following)\s*:\W*$/i.test(lead)) return null;
  const words = lead.replace(/:(\W*)$/, '$1').trimEnd();
  return /\b(?:are|is|were|was)\W*$/i.test(words) ? `${words} below.` : `${words}.`;
}

/**
 * An answer's words without a list that only repeats the name rows under it: ask.html draws one sentence, then the
 * rows (the walk of 21 Dec: eight bullets, a sentence naming five of them again, then three rows). `names` are the
 * names the rows and `rowsNote` cover, with their company words and scores. The list goes whole or stays whole: it
 * stays when a line in it has something more to say or a figure that is not that name's score, when no sentence leads into it, and when there are two lists, since the rows
 * cannot say which name came from which.
 */
export function withoutListedNames(text: string, names: ReadonlyMap<string, ListedName>): string {
  const lines = text.split('\n');
  const start = lines.findIndex((line) => LIST_LINE.test(line));
  if (start < 0) return text;
  let end = start;
  for (let i = start; i < lines.length && (LIST_LINE.test(lines[i]) || !lines[i].trim()); i++) if (lines[i].trim()) end = i + 1;
  const list = lines.slice(start, end).filter((line) => line.trim());
  const before = lines.slice(0, start).join('\n').trimEnd();
  const after = lines.slice(end).join('\n').trim();
  if (!before || after.split('\n').some((line) => LIST_LINE.test(line))) return text;
  if (!list.every((line) => onlyNamesAndScores(LIST_LINE.exec(line)![1], names))) return text;
  // The rows come straight after the words, so with nothing after the list its lead runs on to them as it is.
  if (!after) return before;
  const at = before.lastIndexOf('\n') + 1;
  const lead = leadWithoutList(before.slice(at));
  return lead === null ? text : `${before.slice(0, at)}${lead}\n\n${after}`;
}

/** A name an answer gives that has no row under it. */
export interface NameWithoutRow {
  symbol: string;
  /** Radar shows it the way the answer speaks of it. Solo's Radar lists the names it scored today, not every name in the read. */
  onRadar: boolean;
}

/**
 * The names an answer gives that got no name row, said by code in plain words: every named stock has a
 * row or is covered here. `over` are scored names past the row limit, in the rows' order, and `unscored` those the
 * scan has no score for. `said` are the names the words on screen still give. A name that went with a dropped list
 * is given here with its score, so asking for five gets five; one the words still give is never named a second time.
 */
export function rowsNote({ over, unscored, said }: { over: Array<NameWithoutRow & { score: number }>; unscored: NameWithoutRow[]; said: ReadonlySet<string> }): string[] {
  const list = (parts: string[]) => parts.join(', ').replace(/, ([^,]+)$/, ' and $1');
  if (!over.length) return unscored.length ? [`${list(unscored.map(({ symbol }) => symbol))} ${unscored.length === 1 ? 'has' : 'have'} no score from the scan yet.`] : [];
  const next = over.filter(({ symbol }) => !said.has(symbol));
  const rest = [...over.filter(({ symbol }) => said.has(symbol)), ...unscored];
  return [
    ...(next.length ? [`Then ${list(next.map(({ symbol, score }) => `${symbol} ${score}`))}.`] : []),
    ...(rest.length ? [rest.every(({ onRadar }) => onRadar) ? 'The rest are on Radar.' : 'The others have no row here.'] : []),
  ];
}

/**
 * What a fixed step asks for, as the answer would give it. A step whose answer the reply just gave is
 * dropped (the walk of 18 Dec: an answer listing the strong setups, then "Which names are strong setups
 * right now?" as the first next step).
 */
const LISTED: Array<[RegExp, RegExp]> = [
  [/^Which names are strong setups/, /\bstrong setups?\b/i],
  [/^What does the market look like/, /\bmiddle move\b|\b\d+ (?:closed higher|rose)\b/i],
];

/** True when `answer` already gives what `step` asks for. */
export function alreadyAnswered(step: NextStep, answer: string): boolean {
  return Boolean(answer.trim()) && LISTED.some(([text, given]) => text.test(step.text) && given.test(answer));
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
    if (out.length >= limit || asked.includes(same(step.text)) || asksAgain(step, just) || alreadyAnswered(step, input.answered ?? '')) return false;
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
