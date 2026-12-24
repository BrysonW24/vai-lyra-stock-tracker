import type { SavedSale } from '@/lib/true-return/saved-sales';

/** What the page and Portfolio's row know of a person's saved sales. A read that failed is never "none". */
export type SalesRead =
  | { state: 'loading' }
  | { state: 'ready'; sales: SavedSale[] }
  | { state: 'failed' }
  /** This device is the book, and sales are saved only in an account. */
  | { state: 'device' }
  | { state: 'signed-out' };

const ADDRESS = '/api/portfolio/sales';

export async function readSales(): Promise<SalesRead> {
  try {
    const response = await fetch(ADDRESS, { cache: 'no-store' });
    if (response.status === 401) return { state: 'signed-out' };
    const body = (await response.json()) as { ok?: boolean; demo?: boolean; sales?: SavedSale[] };
    if (body.demo) return { state: 'device' };
    return response.ok && body.ok && Array.isArray(body.sales) ? { state: 'ready', sales: body.sales } : { state: 'failed' };
  } catch {
    return { state: 'failed' };
  }
}

/** The ids and the time go in the body, so no web address carries them. Null when no answer came back. */
async function send<T>(method: 'DELETE' | 'POST', body: Record<string, unknown>): Promise<T | null> {
  try {
    const response = await fetch(ADDRESS, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return (await response.json()) as T;
  } catch {
    return null;
  }
}
export const removeSaved = (sales: SavedSale[]) => send<{ ok: boolean; removedAt?: string; why?: string }>('DELETE', { ids: sales.map(({ id }) => id) });
export const putBackSaved = (removedAt: string) => send<{ ok: boolean; why?: string }>('POST', { removedAt });

export const salesCount = (count: number) => `${count} sale${count === 1 ? '' : 's'}`;
