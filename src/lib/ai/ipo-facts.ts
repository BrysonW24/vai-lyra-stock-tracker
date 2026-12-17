/**
 * What the AI may know about listings: only the stored `ipos` table, read the way /ipos reads it,
 * never the bundled sample file. Each fact says where it came from and the day it was read, carries
 * the offer price and date only (no current price or return: the table holds none with a date), says
 * when a listing is not confirmed, and says so when the read failed rather than "there are none".
 * Withdrawn and other unknown statuses never reach the dataset (mapIpoRow drops them).
 */
import type { IpoDataset } from '@/lib/ipos-live';
import type { IpoCompany } from '@/lib/ipos';

export interface IpoEvidenceItem {
  id: string;
  text: string;
}

const day = (iso: string | null | undefined): string => (iso ? iso.slice(0, 10) : 'an unknown day');

function priceWords(i: IpoCompany): string {
  if (!Number.isFinite(i.offerPrice)) return 'no offer price stored';
  const high = i.offerPriceHigh && Number.isFinite(i.offerPriceHigh) ? `-$${i.offerPriceHigh}` : '';
  return `offer price $${i.offerPrice}${high}`;
}

function when(i: IpoCompany): string {
  if (i.status === 'unconfirmed') return `expected ${i.ipoDate}, date passed and not confirmed as listed`;
  if (i.status === 'upcoming') return `expected ${i.ipoDate}`;
  if (i.status === 'priced') return `priced, expected ${i.ipoDate}`;
  return `listed ${i.ipoDate}`;
}

function sourceWords(i: IpoCompany, data: IpoDataset): string {
  return i.source
    ? `${i.source.name}, read ${day(i.source.readAt ?? data.updatedAt)}`
    : `Lyra's stored listings, synced ${day(data.updatedAt)}`;
}

/** One fact per listing. */
export function ipoFact(i: IpoCompany, data: IpoDataset): string {
  return `${i.companyName} (${i.symbol}): ${when(i)}; ${priceWords(i)} (source: ${sourceWords(i, data)})`;
}

/** The listings worth stating: nearest upcoming first, the latest listed, and the ones not confirmed. */
function pick(data: IpoDataset): IpoCompany[] {
  const by = (keep: (i: IpoCompany) => boolean, cmp: (a: IpoCompany, b: IpoCompany) => number, n: number) =>
    data.ipos.filter(keep).sort(cmp).slice(0, n);
  return [
    ...by((i) => i.status === 'upcoming' || i.status === 'priced', (a, b) => a.ipoDate.localeCompare(b.ipoDate), 8),
    ...by((i) => i.status === 'recent', (a, b) => b.ipoDate.localeCompare(a.ipoDate), 6),
    ...by((i) => i.status === 'unconfirmed', (a, b) => b.ipoDate.localeCompare(a.ipoDate), 4),
  ];
}

/** The chat grounding block. Empty where only a sample exists (Solo), so it says nothing there. */
export function ipoGrounding(data: IpoDataset | null | undefined): string {
  if (!data || data.source === 'sample') return '';
  if (data.source === 'unavailable') {
    return [
      'LISTINGS: Lyra could not read the stored listings just now.',
      "Say listings couldn't be read; do not say there are none.",
    ].join(' ');
  }
  const picked = pick(data);
  const head = data.source === 'stale'
    ? `LISTINGS (the stored list has not synced lately, last sync ${day(data.updatedAt)}; only the offer price and date are held, there is no current price or return, so give none):`
    : 'LISTINGS (stored list; only the offer price and date are held, there is no current price or return, so give none):';
  if (picked.length === 0) return `${head}\n- The stored list holds no listings that are coming up or recently listed.`;
  return [head, ...picked.map((i) => `- ${ipoFact(i, data)}`)].join('\n');
}

const ASKS = ['ipo', 'ipos', 'listing', 'listings', 'listed'];

/** Evidence items for the search tool: stored rows only, matched on name or symbol. A failed read is said as one item. */
export function ipoEvidence(data: IpoDataset, query: string, limit = 6): IpoEvidenceItem[] {
  if (data.source === 'sample') return [];
  const terms = query.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 2);
  if (terms.length === 0) return [];
  const asksListings = terms.some((t) => ASKS.includes(t));
  if (data.source === 'unavailable') {
    return asksListings ? [{ id: 'ipo:read-failed', text: "Listings couldn't be read just now; that is not the same as there being none." }] : [];
  }
  const picked = pick(data);
  return data.ipos
    .filter((i) => terms.some((t) => i.symbol.toLowerCase() === t || i.companyName.toLowerCase().includes(t)) || (asksListings && picked.includes(i)))
    .slice(0, limit)
    .map((i) => ({ id: `ipo:${i.symbol}`, text: ipoFact(i, data) }));
}
