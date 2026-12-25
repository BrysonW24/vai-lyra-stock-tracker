/**
 * What Ask answered to a card's question, kept in this page's memory. Each answer spends some of the day's free
 * allowance, so one tap asks once: a second tap, a reopened sheet or a way back to the page shows the answer already
 * given. Every page draws its own Ask, so the sheet alone would forget it. Nothing is written to the device. It goes
 * with a reload, a new day, a new chat, and when the reader signs in or out: an answer can quote their portfolio.
 */
import type { AiFailureReason } from '@/lib/ai/failures';
import type { CardAsk } from '@/lib/launcher-events';
import { localDayIso } from '@/lib/local-day';
import type { ChatMessage, CodeNext } from './ChatWidget';

export interface CardChat {
  messages: ChatMessage[];
  suggestions: string[];
  codeNext: CodeNext;
  nextLink: { href: string; label: string } | null;
  /** Set when no answer came: the question is kept with Try again, and is not asked by itself. */
  failed: AiFailureReason | null;
  /** The conversation carried the reader's device-held book, so it is never continued by a question that withholds it. */
  bookInChat: boolean;
}

const kept = new Map<string, CardChat & { day: string; signedIn: boolean }>();

export const sameAsk = (a: CardAsk | null | undefined, b: CardAsk | null | undefined) => Boolean(a && b && keyOf(a) === keyOf(b));
const keyOf = (ask: CardAsk) => `${ask.card}\n${ask.question}`;

/** Goes up each time everything is forgotten. A conversation remembers the one it began in. */
let reader = 0;
export const cardChatReader = (): number => reader;

/** `began` is `cardChatReader()` when the conversation began: one from before the last forgetting is never kept. */
export function keepCardChat(ask: CardAsk, signedIn: boolean, chat: CardChat, began: number): void {
  if (began !== reader) return;
  kept.set(keyOf(ask), { ...chat, day: localDayIso(new Date()), signedIn });
}

export function keptCardChat(ask: CardAsk, signedIn: boolean): CardChat | null {
  const found = kept.get(keyOf(ask));
  if (!found) return null;
  if (found.signedIn === signedIn && found.day === localDayIso(new Date())) return found;
  kept.delete(keyOf(ask));
  return null;
}

export function forgetCardChat(ask: CardAsk): void {
  kept.delete(keyOf(ask));
}

/**
 * Signing out or in keeps the page's memory, so the next person here must not be shown the last one's answers, nor one
 * that was still on its way to them.
 */
export function forgetCardChats(): void {
  reader += 1;
  kept.clear();
}
