/**
 * The phone bar and the Explore drawer open chat and feedback, which the floating launcher owns.
 * A window event keeps that one owner without threading state through every page's shell.
 */
export const OPEN_LAUNCHER_EVENT = 'lyra:open-launcher';
export type LauncherSlot = 'chat' | 'feedback';

export function openLauncher(slot: LauncherSlot): void {
  window.dispatchEvent(new CustomEvent<LauncherSlot>(OPEN_LAUNCHER_EVENT, { detail: slot }));
}
