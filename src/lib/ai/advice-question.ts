/**
 * "Should I sell it?" is answered by code, not by a model. Left to the model, one try asked for more
 * figures and suggested setups to look for, and the next was stopped by the output guard with words
 * about a draft. A reader asking for advice gets the same plain answer every time, on every deploy.
 *
 * Narrow on purpose: a question about the scan, a record to keep ("should I add it to my
 * watchlist?") or a look back ("should I have bought?") still goes to the model, where the guard
 * holds its answer.
 */
import { extractSymbols } from '@/lib/ai/question-signals';

const TRADE = String.raw`(?:buy|sell|hold|keep|short|dump|trim|exit|invest|get (?:in|out)|take (?:my |some )?profits?|cut (?:my )?loss(?:es)?|top up|buy more|sell (?:some|all))`;
const TRADING = String.raw`(?:buying|selling|holding|keeping|shorting|dumping|trimming|exiting|investing|getting (?:in|out)|taking (?:my |some )?profits?)`;
const SOFTENER = String.raw`(?:(?:now|just|really|actually|still|also|maybe|then|probably)\s+){0,2}`;

const ASKS_FOR_ADVICE: RegExp[] = [
  new RegExp(`\\b(?:should|shall|ought)\\s+(?:i|we)\\s+${SOFTENER}(?:${TRADE}|be\\s+${TRADING})\\b`),
  new RegExp(`\\bwould you\\s+${SOFTENER}${TRADE}\\b`),
  new RegExp(`\\bdo you (?:recommend|suggest|advise)\\s+(?:me\\s+)?(?:${TRADING}|that i ${TRADE}|to ${TRADE})\\b`),
  /\bis (?:it|now|this) (?:a |the )?(?:good |right |bad )?time to (?:buy|sell|get in|get out|invest|take profits?)\b/,
  // "Is NVDA a buy?" - never "a buy signal" or "a buy setup", which is a question about the scan.
  /\bis\s+[a-z0-9.$-]+\s+(?:a |an )?(?:strong )?(?:buy|sell|hold)\b(?!\s+(?:signal|setup|zone|score|rating))/,
  /\bis\s+[a-z0-9.$-]+\s+worth (?:buying|selling|holding|keeping)\b/,
  /\bwhat (?:should|shall) (?:i|we) (?:buy|sell|invest in|do with)\b/,
  /\bwhich (?:stocks?|shares?|one|ones|name)?\s*(?:should|shall) (?:i|we) (?:buy|sell)\b/,
  /\bhow much should (?:i|we) (?:buy|sell|invest|put)\b/,
  /^\W*(?:buy|sell|hold)\b.{0,40}\bor\b.{0,12}\b(?:buy|sell|hold|wait)\b/,
];

export function asksForAdvice(message: string): boolean {
  const asked = message.toLowerCase().replace(/\s+/g, ' ').trim();
  return ASKS_FOR_ADVICE.some((pattern) => pattern.test(asked));
}

/** One refusal: what Lyra does not do, then what it can show in place of it. No figure, so none can be wrong. */
export function adviceRefusal(question: string, withheldBook: boolean): { text: string; suggestions: string[] } {
  const [symbol] = extractSymbols(question);
  const offer = symbol
    ? `I can show you what the scan reads for ${symbol} instead: its score, RSI, MACD and volume.`
    : `I can show you instead what the scan reads for a name it covers${withheldBook ? '.' : ', or go through your holdings and alerts.'}`;
  return {
    text: `Lyra is research only, so I will not tell you whether to buy, sell or hold. ${offer}`,
    suggestions: [
      ...(symbol ? [`How does the scan read ${symbol}?`] : ['What stands out on the scan today?']),
      ...(withheldBook ? [] : ['Show my portfolio']),
    ],
  };
}
