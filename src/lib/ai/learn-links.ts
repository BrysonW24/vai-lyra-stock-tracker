import { getModule, getModuleHref, topicNames } from '@/lib/education';
import { getTrack, lessonLink } from '@/lib/lessons';

/**
 * The words that lead from a question in Ask to a page in Learn. One list for every lesson and topic:
 * a new lesson joins by adding its entry here, and nothing else changes. Code matches the words, so no
 * model decides a link, and a page that is not written gets none (learnLinksFor checks each address).
 *
 * Terms are lower case, with spaces where a hyphen may be written. A longer term wins over a shorter
 * one inside it ("gross margin" over "margin"), and where two pages share a term the earlier one wins,
 * so a lesson goes above the topic it draws on. `ends` are terms that count only where the question ends on
 * them: "What is a stock?" is about a share, "What is a stock split?" is not.
 */
export type LearnPage = { lesson: [track: string, id: string] } | { topic: string };

export const LEARN_TERMS: ReadonlyArray<{ page: LearnPage; terms: readonly string[]; ends?: readonly string[] }> = [
  // Lyra itself.
  { page: { lesson: ['lyra-itself', 'what-a-share-is'] }, terms: [], ends: ['what is a share', 'what a share is', 'what is a stock', 'what are shares', 'what are stocks'] },
  { page: { lesson: ['lyra-itself', 'price-and-momentum'] }, terms: ['momentum'] },
  { page: { lesson: ['lyra-itself', 'rsi-in-plain-words'] }, terms: ['rsi', 'relative strength index', 'oversold', 'overbought'] },
  { page: { lesson: ['lyra-itself', 'macd-in-plain-words'] }, terms: ['macd'] },
  { page: { lesson: ['lyra-itself', 'risk-comes-first'] }, terms: ['position size', 'position sizing', 'size a position', 'risk per trade'] },
  { page: { lesson: ['lyra-itself', 'how-lyra-helps'] }, terms: ['what does lyra do', 'what can lyra do', 'how does lyra help'] },
  // How markets fit together.
  { page: { lesson: ['how-markets-fit-together', 'the-map'] }, terms: ['main markets', 'bond market', 'money market'] },
  { page: { lesson: ['how-markets-fit-together', 'what-this-study-is-called'] }, terms: ['global macro', 'intermarket'] },
  { page: { lesson: ['how-markets-fit-together', 'speed-and-change-of-speed'] }, terms: ['rate of change'] },
  { page: { lesson: ['how-markets-fit-together', 'inside-the-share-market'] }, terms: ['cyclical', 'defensive share', 'defensive stock', 'defensive sector', 'defensive group'] },
  { page: { lesson: ['how-markets-fit-together', 'when-markets-agree'] }, terms: ['markets agree', 'markets disagree'] },
  { page: { lesson: ['how-markets-fit-together', 'liquidity'] }, terms: ['liquidity', 'central bank'] },
  { page: { lesson: ['how-markets-fit-together', 'the-track-record'] }, terms: ['track record', 'no better than usual'] },
  { page: { lesson: ['how-markets-fit-together', 'risk-first'] }, terms: ['market check'] },
  // Topics.
  { page: { topic: 'macd-histogram' }, terms: ['histogram'] },
  { page: { topic: 'macd' }, terms: ['signal line'] },
  { page: { topic: 'moving-averages' }, terms: ['moving average', 'sma', '50 day average', '200 day average', '50 day line', '200 day line'] },
  { page: { topic: 'volume-confirmation' }, terms: ['volume'] },
  { page: { topic: 'support-resistance' }, terms: ['support and resistance', 'support level', 'support line', 'resistance level', 'resistance line'] },
  { page: { topic: 'momentum-recovery' }, terms: ['momentum recovery', 'recovery signal'] },
  { page: { topic: 'overextension' }, terms: ['overextended', 'overextension'] },
  { page: { topic: 'distance-from-low' }, terms: ['distance from low', 'recent low'] },
  { page: { topic: 'timeframes' }, terms: ['timeframe', 'time frame', 'which chart to read', 'which chart should i'] },
  { page: { topic: 'taking-profit' }, terms: ['take profit', 'taking profit', 'trim', 'trimming', 'vertical move'] },
  { page: { topic: 'gross-margin' }, terms: ['gross margin'] },
  { page: { topic: 'eps-growth' }, terms: ['eps growth', 'earnings growth', 'eps', 'earnings per share'] },
  { page: { topic: 'revenue-growth' }, terms: ['revenue growth', 'sales growth'] },
  { page: { topic: 'ev-ebitda' }, terms: ['ev/ebitda', 'ev to ebitda', 'enterprise value'] },
  { page: { topic: 'ebitda' }, terms: ['ebitda'] },
  { page: { topic: 'price-to-sales' }, terms: ['price to sales', 'p/s'] },
  { page: { topic: 'earnings-per-share' }, terms: ['p/e', 'pe ratio', 'price to earnings'] },
  { page: { topic: 'free-cash-flow' }, terms: ['free cash flow', 'fcf'] },
  { page: { topic: 'market-cap' }, terms: ['market cap', 'market capitalisation', 'market capitalization'] },
  { page: { topic: 'risk-reward' }, terms: ['risk/reward', 'risk reward', 'risk to reward', 'reward to risk'] },
  { page: { topic: 'candle-closes' }, terms: ['candle', 'candlestick'] },
];

export interface LearnLink {
  title: string;
  href: string;
}

/** The most links one answer carries. */
export const LEARN_LINKS_MAX = 2;

/** A page's title and address, or null when it is not written. */
export function learnPage(page: LearnPage): LearnLink | null {
  if ('topic' in page) {
    const topic = getModule(page.topic);
    return topic ? { title: topicNames(topic.title).short, href: getModuleHref(topic.id) } : null;
  }
  const [track, id] = page.lesson;
  const lesson = getTrack(track)?.lessons.find((one) => one.id === id);
  return lesson ? { title: lesson.title, href: lessonLink(track, id) } : null;
}

const plain = (text: string): string => text.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[-\u2010-\u2015]/g, ' ').replace(/\s+/g, ' ');
const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
/** The term as a whole word or phrase, with a plain plural allowed. */
const termPattern = (term: string, atEnd = false): RegExp =>
  new RegExp(`(?<![a-z0-9])${escaped(plain(term)).replace(/ /g, ' +')}(?:s|es)?${atEnd ? '(?=[ ?.!]*$)' : '(?![a-z0-9])'}`, 'g');

/**
 * The Learn pages a question touches: at most two, in the order the question names them, and none when
 * no term matches. Only pages that exist are returned.
 */
export function learnLinksFor(question: string | null | undefined, max: number = LEARN_LINKS_MAX): LearnLink[] {
  if (!question) return [];
  const text = plain(question);
  const found: Array<{ entry: number; start: number; end: number }> = [];
  LEARN_TERMS.forEach(({ terms, ends = [] }, entry) => {
    const patterns = [...terms.map((term) => termPattern(term)), ...ends.map((term) => termPattern(term, true))];
    for (const pattern of patterns) for (const match of text.matchAll(pattern)) {
      const start = match.index ?? 0;
      found.push({ entry, start, end: start + match[0].length });
    }
  });
  // Longest first, then the list's own order: the words one page took are not given to another.
  found.sort((a, b) => b.end - b.start - (a.end - a.start) || a.entry - b.entry || a.start - b.start);
  const taken: typeof found = [];
  for (const one of found) {
    if (taken.some((kept) => kept.entry === one.entry || (one.start < kept.end && kept.start < one.end))) continue;
    taken.push(one);
  }
  const links: LearnLink[] = [];
  for (const one of taken.sort((a, b) => a.start - b.start)) {
    const link = learnPage(LEARN_TERMS[one.entry]!.page);
    if (link && !links.some((kept) => kept.href === link.href)) links.push(link);
    if (links.length >= max) break;
  }
  return links;
}
