/**
 * The phone bar and the Explore drawer open chat and feedback, which the floating launcher owns.
 * A window event keeps that one owner without threading state through every page's shell.
 */
export const OPEN_LAUNCHER_EVENT = 'lyra:open-launcher';
export type LauncherSlot = 'chat' | 'feedback';

/** A question a card hands to Ask. The sheet names the card, and asks the question once. */
export interface CardAsk {
  question: string;
  /** The card's own title, as the reader saw it: "Ones to watch". */
  card: string;
  /** What the question is about, as it reads after "for": "NWR", "your portfolio". Left out, Ask says it reads today's scan. */
  about?: string;
}

/** What the event carries: the slot, and for chat the card's question, if one opened it. */
export type LauncherRequest = { slot: LauncherSlot; ask?: CardAsk };

export function openLauncher(slot: LauncherSlot, ask?: CardAsk): void {
  window.dispatchEvent(new CustomEvent<LauncherRequest>(OPEN_LAUNCHER_EVENT, { detail: { slot, ask } }));
}
