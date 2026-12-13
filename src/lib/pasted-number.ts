import type { ClipboardEvent } from 'react';

/**
 * A number box drops a paste it cannot read ("1e", "1,000") without a word. This refuses it out loud:
 * returns the sentence to show, or null when the paste is a number and goes in as usual.
 */
export function refusedPaste(event: ClipboardEvent<HTMLInputElement>): string | null {
  const text = event.clipboardData.getData('text').trim();
  if (!text || Number.isFinite(Number(text))) return null;
  event.preventDefault();
  return `"${text.slice(0, 20)}" is not a number, so nothing was pasted. Type the figure without commas or symbols.`;
}
