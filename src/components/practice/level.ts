/** The stop and target on a pretend trade, as a person types them. */

export type LevelSide = 'stop' | 'target';

/** A level as typed. Null when the box is empty, NaN when it is not a price. */
export function levelOf(text: string): number | null {
  const plain = text.replace(/[\s,]/g, '');
  if (!plain) return null;
  return /^(\d+\.?\d*|\.\d+)$/.test(plain) && Number(plain) > 0 ? Number(plain) : Number.NaN;
}

/** What is wrong with a level as typed. It keeps Buy off, whether or not it is on the screen yet. */
export function levelWrong(text: string, price: number, side: LevelSide): string | undefined {
  const at = levelOf(text);
  if (at === null) return undefined;
  if (Number.isNaN(at)) return 'Enter a price.';
  if (side === 'stop') return at >= price ? 'Needs to be below the price.' : undefined;
  return at <= price ? 'Needs to be above the price.' : undefined;
}

/**
 * Whether typing more on the end could still make it right: "1" may be the start of "100", and "0" of "0.50". More
 * digits only ever make a number bigger, so a stop that is too high never can, and nor can a target like 82.3 when the
 * price is 82.40, where the point is already typed.
 */
export function moreCouldFix(text: string, price: number, side: LevelSide): boolean {
  const plain = text.replace(/[\s,]/g, '');
  if (!/^\d*\.?\d*$/.test(plain)) return false;
  const at = Number(plain) || 0;
  if (side === 'stop') return at < price;
  const [, part] = plain.split('.');
  // Nines typed after the point come close to one more in its last place, and never reach it.
  return part === undefined || at + 10 ** -part.length - price > 1e-9;
}
