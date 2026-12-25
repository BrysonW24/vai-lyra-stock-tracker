/**
 * The conversation on the Ask page, kept while Lyra stays open: every page draws its own Ask, so leaving the page
 * would lose it. An answer that comes after the reader has left lands here, and the Ask button says it is ready.
 * It is memory only and nothing is written to the device. An answer can quote the reader's portfolio, so a reload
 * clears it, and so do a new chat, a new day and signing in or out. The page also checks `signedIn` before it shows
 * any of it: a sign-in can run out by itself, with nobody pressing Sign out.
 */
import { localDayIso } from '@/lib/local-day';
import { deviceTimezone } from '@/lib/timezone';
import { cardChatReader, type CardChat } from './card-answers';
import type { ChatMessage } from './ChatWidget';

export interface KeptChat extends CardChat {
  id: number;
  /** An answer is on its way. */
  reading: boolean;
  /** When its first question was asked, in milliseconds. */
  startedAt: number;
  /** Turns before this one are on screen only: they are not sent with a question. */
  sendFrom: number;
  /** Whether the reader was signed in when it was given. */
  signedIn: boolean;
}

let kept: (KeptChat & { reader: number; day: string }) | null = null;
let ready = false;
/** Ask pages on screen now. */
let open = 0;
let lastId = 0;
const listeners = new Set<() => void>();
const today = () => localDayIso(new Date(), deviceTimezone());
const tell = () => listeners.forEach((listener) => listener());

export const newChatId = (): number => (lastId += 1);

export function keptChat(): KeptChat | null {
  return kept && kept.reader === cardChatReader() ? kept : null;
}

/** The conversation as Ask is opened. The day is looked at only here, so none goes at midnight while it is being read. */
export function reopenChat(): KeptChat | null {
  if (kept && kept.day !== today()) forgetChat();
  return keptChat();
}

/** `reader` is `cardChatReader()` when the conversation began: one from before a sign-out is never kept for the next person. */
export function keepChat(chat: KeptChat, reader: number): void {
  if (reader !== cardChatReader()) return;
  kept = { ...chat, reader, day: today() };
}

/** What came back for the conversation that asked: an answer, or `failed` and none. One started since is left alone. */
export function settleChat(id: number, reply: ChatMessage | null, change: Partial<CardChat> = {}): void {
  const chat = keptChat();
  if (!chat || chat.id !== id || !chat.reading) return;
  kept = { ...chat, reader: cardChatReader(), day: today(), failed: null, ...change, messages: reply ? [...chat.messages, reply] : chat.messages, reading: false };
  ready = open === 0;
  tell();
}

/**
 * The panel beside a page, opened as a page: its conversation joins the end of the one kept here. The earlier turns
 * stay on screen and are not sent with the next question, so an answer about one company is never given for another.
 */
export function joinChat(chat: KeptChat, reader: number): void {
  const before = keptChat();
  if (!before || before.signedIn !== chat.signedIn) return keepChat(chat, reader);
  if (before.id === chat.id) return;
  keepChat({ ...chat, messages: [...before.messages, ...chat.messages], sendFrom: before.messages.length + chat.sendFrom, startedAt: before.startedAt }, reader);
}

export function forgetChat(): void {
  kept = null;
  ready = false;
  tell();
}

/** An answer came while the Ask page was closed, and has not been seen. */
export const answerReady = (): boolean => ready && keptChat() !== null;

/** The Ask page is on screen. Call what it returns when it goes. */
export function askPageOpen(): () => void {
  open += 1;
  ready = false;
  tell();
  return () => {
    open -= 1;
  };
}

export function onKeptChat(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
