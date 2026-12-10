import { namesOnlyAllowedTickers, parseChatReply } from '@/lib/ai/prompts/chat';
import { plainSignalText } from '@/lib/ai/plain-signal-words';

/**
 * The last step before a reply is shown. First the follow-up marker is lifted out of the text into
 * chips and any chip naming a ticker the reader never mentioned or held is dropped (parseChatReply);
 * then no machine label reaches the reader, in the answer or in a chip (plainSignalText).
 */
export function finishChatReply(text: string, ownSuggestions: string[], readerSymbols: Set<string>): { text: string; suggestions: string[] } {
  const tidied = parseChatReply(text, false, readerSymbols);
  // Chips the model call returned itself get the same reader-ticker rule as the parsed ones.
  const own = ownSuggestions.filter((q) => namesOnlyAllowedTickers(q, readerSymbols));
  const chips = own.length ? own : tidied.suggestions;
  return { text: plainSignalText(tidied.answer), suggestions: chips.map(plainSignalText) };
}
