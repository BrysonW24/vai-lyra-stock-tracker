/**
 * The page a reader pressed Ask on, so the Ask page can say where they came from and answer about it. It is held in
 * this page's memory and never put in a web address: the page can be a stock they hold or watch. A reload clears it,
 * and so does signing in or out.
 */
import { cardChatReader } from './card-answers';

export const ASK_PATH = '/ask';

/** `pageFigures`: that page's own figures are among what Ask answers from (the economy pages). */
let last: { path: string; pageFigures: boolean; reader: number } | null = null;

/** Called as Ask is pressed. Pressing it on another page replaces what this one left. */
export function rememberPage(path: string, pageFigures = false): void {
  if (path !== ASK_PATH) last = { path, pageFigures, reader: cardChatReader() };
}

/** The reader took the page out of their question: it does not come back with them. */
export function forgetPage(): void {
  last = null;
}

export function rememberedPage(): { path: string; pageFigures: boolean } | null {
  return last && last.reader === cardChatReader() ? last : null;
}
