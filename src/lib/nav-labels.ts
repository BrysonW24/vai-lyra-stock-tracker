/** The evening briefing's name in the menu, as the Explore design draws it. */
export const BRIEFING_NAV_LABEL = 'Evening Brief';

/**
 * While the briefing is switched off, the page and its past briefings stay, so its name says it is
 * paused rather than promise an evening send. Once it is on, the name is the plain one.
 */
export function briefingNavLabel(on: boolean): string {
  return on ? BRIEFING_NAV_LABEL : `${BRIEFING_NAV_LABEL} (paused)`;
}
