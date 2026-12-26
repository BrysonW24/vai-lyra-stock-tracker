/**
 * The chat turns that log a trade, left out of what a model is sent.
 *
 * A reader logs a trade by telling the chat, and earlier turns travel with every later question.
 * Without an account and without a key of their own, a model sees their trades only when they have
 * switched "Include my portfolio" on. The chat on screen keeps every turn; only the request changes.
 * The browser and the route both apply it, so one function decides.
 */
import { detectPriceWithoutAmount, detectSellLogIntent, parseTradeLogIntent } from '@/lib/trading/trade-intent';

interface Turn {
  role: 'user' | 'assistant';
  content: string;
  /** The card a reply carried. It marks a trade the code could not read from the sentence. */
  action?: { type?: string } | null;
}

/**
 * The conversation without its trade turns: the reader's sentence and the reply to it. The last
 * message is the question being asked now, so it always stays. `held` is the reader's own tickers: a
 * lower-case name they hold makes a trade sentence too, so it is dropped like any other.
 */
export function withoutTradeTurns<T extends Turn>(messages: readonly T[], zone?: string | null, held: readonly string[] = []): T[] {
  const dropped = new Set<number>();
  messages.forEach((turn, i) => {
    if (turn.role === 'user' && (parseTradeLogIntent(turn.content, { readerZone: zone, held }) || detectSellLogIntent(turn.content) || detectPriceWithoutAmount(turn.content))) {
      dropped.add(i);
      if (messages[i + 1]?.role === 'assistant') dropped.add(i + 1);
    }
    if (turn.role === 'assistant' && turn.action?.type === 'log_trade') {
      dropped.add(i);
      if (messages[i - 1]?.role === 'user') dropped.add(i - 1);
    }
  });
  return messages.filter((_, i) => i === messages.length - 1 || !dropped.has(i));
}
