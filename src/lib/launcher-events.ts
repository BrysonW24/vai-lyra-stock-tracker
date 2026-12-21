/**
 * The phone bar and the Explore drawer open chat and feedback, which the floating launcher owns.
 * A window event keeps that one owner without threading state through every page's shell.
 */
export const OPEN_LAUNCHER_EVENT = 'lyra:open-launcher';
export type LauncherSlot = 'chat' | 'feedback';

/** What the event carries: the slot, and for chat a question to start from, which the reader sends. */
export type LauncherRequest = { slot: LauncherSlot; question?: string };

export function openLauncher(slot: LauncherSlot, question?: string): void {
  window.dispatchEvent(new CustomEvent<LauncherRequest>(OPEN_LAUNCHER_EVENT, { detail: { slot, question } }));
}
