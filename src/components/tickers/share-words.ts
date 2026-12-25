/** What one share is paid, to the cent or as finely as it was declared: "US$0.12", "US$0.255". */
export const paidWords = (dollars: number): string => `US$${dollars.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;

/** A share's worth to the cent: "US$0.52". Under half a cent keeps its digits, so a small figure never reads as nought. */
export function shareWords(dollars: number): string {
  const size = Math.abs(dollars);
  return `US$${size > 0 && size < 0.005 ? String(Number(size.toPrecision(2))) : size.toFixed(2)}`;
}
