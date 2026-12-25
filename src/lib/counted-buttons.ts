/**
 * The only names a press can be counted under. A button is counted when it carries `data-count` with one of these;
 * every other press sends nothing. A name is written here and never built from what is on the page.
 */
export const COUNTED_BUTTONS = ['ask-open', 'explore-open'] as const;

export type CountedButton = (typeof COUNTED_BUTTONS)[number];

export function countedName(value: string | null | undefined): CountedButton | null {
  return COUNTED_BUTTONS.find((name) => name === value) ?? null;
}
