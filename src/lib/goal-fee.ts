/**
 * The one figure a reader can add to the Made-up view of their goal, and where that view is. Kept apart from
 * goal-made-up.ts because the browser uses it, and the sums there run on the server only.
 */

/** More than any fund charges, so a figure over it is a slip. */
export const MOST_FEE_PCT = 10;

/** A yearly fee as typed or as in the address: 0 for none, null when it is not one. */
export function readFee(text: string): number | null {
  const typed = text.trim().replace(/\s*%$/, '');
  if (typed === '') return 0;
  if (!/^(?:\d{1,2}(?:\.\d{1,2})?|\.\d{1,2})$/.test(typed)) return null;
  const fee = Number(typed);
  return fee <= MOST_FEE_PCT ? fee : null;
}

/** "1%", "0.07%". */
export const feeWords = (feePct: number): string => `${Number(feePct.toFixed(2))}%`;

/** Where the Made-up view is. Only the view and the fee are in the address, never an amount. */
export const madeUpHref = (feePct = 0): string => `/goal?view=made-up${feePct > 0 ? `&fee=${Number(feePct.toFixed(2))}` : ''}`;
