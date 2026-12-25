import { cacheGet, cacheSet } from '@/lib/cache';
import { getInsiderFilings } from '@/lib/emerging-winner/insider-filings';
import { insiderLine } from '@/lib/ticker-more';

/** How long a failed read is left alone before a page view asks SEC EDGAR again. A tap on the row always asks. */
const RETRY_SECONDS = 600;
const FAILED = { status: 'unavailable' as const };

/**
 * The shut insider row's count for a name whose trades nobody has read yet: it asks SEC EDGAR after the page is
 * drawn, inside a Suspense whose fallback is the row's plain line. SEC's answer is kept for six hours, so the
 * next reader gets the count with the page. A failed read is held for ten minutes, so page views do not keep
 * asking SEC while it is refusing.
 */
export async function InsiderCount({ symbol }: { symbol: string }) {
  const failedKey = `sec:form4:count-failed:v1:${symbol.toUpperCase()}`;
  const held = await cacheGet<boolean>(failedKey);
  const read = held ? FAILED : await getInsiderFilings(symbol).catch(() => FAILED);
  if (!held && read.status === 'unavailable') await cacheSet(failedKey, true, RETRY_SECONDS);
  return <span className={read.status === 'unavailable' ? 'text-negative' : undefined}>{insiderLine(read, { dated: true })}</span>;
}
