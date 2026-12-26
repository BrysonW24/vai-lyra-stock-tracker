/**
 * The phone bar and the Explore drawer open chat and feedback, which the floating launcher owns.
 * A window event keeps that one owner without threading state through every page's shell.
 */
export const OPEN_LAUNCHER_EVENT = 'lyra:open-launcher';
export type LauncherSlot = 'chat' | 'feedback';

/** One fact on a card, and where it is from with its date: "Award record · 15 Dec". */
export type CardFact = { fact: string; source: string };
/** An answer the card already holds, written by code from what it shows. Ask draws it as rows and asks no model. */
export interface CardFacts {
  pulse: string;
  rows: CardFact[];
  risk: CardFact;
  /** What to ask next, and the page to open. */
  asks: string[];
  open: { label: string; href: string };
}

/** A question a card hands to Ask. The sheet names the card, and asks the question once. */
export interface CardAsk {
  question: string;
  /** The card's own title, as the reader saw it: "Ones to watch". */
  card: string;
  /** What the question is about, as it reads after "for": "NWR", "your portfolio". Left out, Ask says it reads Lyra's last scan. */
  about?: string;
  /** Set when the card itself holds the answer. */
  facts?: CardFacts;
}

/** What the event carries: the slot, and for chat the card's question, if one opened it. */
export type LauncherRequest = { slot: LauncherSlot; ask?: CardAsk };

export function openLauncher(slot: LauncherSlot, ask?: CardAsk): void {
  window.dispatchEvent(new CustomEvent<LauncherRequest>(OPEN_LAUNCHER_EVENT, { detail: { slot, ask } }));
}
