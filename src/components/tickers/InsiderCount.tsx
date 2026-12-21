import { getInsiderFilings } from '@/lib/emerging-winner/insider-filings';
import { insiderLine } from '@/lib/ticker-more';

/**
 * The shut insider row's count for a name whose trades nobody has read yet: it asks SEC EDGAR after the page is
 * drawn, inside a Suspense whose fallback is the row's plain line. SEC's answer is kept for six hours, so the
 * next reader gets the count with the page.
 */
export async function InsiderCount({ symbol }: { symbol: string }) {
  const read = await getInsiderFilings(symbol).catch(() => ({ status: 'unavailable' as const }));
  return <span className={read.status === 'unavailable' ? 'text-negative' : undefined}>{insiderLine(read)}</span>;
}
