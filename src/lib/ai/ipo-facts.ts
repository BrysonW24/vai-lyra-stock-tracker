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

/** Words that say nothing about which company is meant: fillers, question words and the endings of company names. */
const COMMON = new Set([
  'the', 'and', 'for', 'with', 'from', 'what', 'which', 'when', 'how', 'why', 'who', 'are', 'was', 'any', 'all', 'new', 'now', 'one', 'can', 'has', 'have', 'will', 'about', 'tell', 'show', 'give', 'price', 'prices', 'stock', 'stocks', 'share', 'shares', 'outlook', 'coming', 'soon', 'next', 'this', 'that', 'more', 'less', 'much', 'many', 'good', 'best', 'top', 'big', 'buy', 'sell', 'run', 'see', 'out', 'up', 'on', 'in', 'at', 'it', 'is', 'of', 'to', 'a', 'an', 'or', 'by', 'my', 'me', 'do', 'be', 'so', 'we', 'us', 'go', 'no', 'if', 'as',
  'inc', 'corp', 'corporation', 'co', 'company', 'ltd', 'limited', 'plc', 'llc', 'lp', 'holdings', 'holding', 'group', 'acquisition', 'capital', 'trust', 'technologies', 'technology', 'international', 'global', 'partners',
]);

const words = (text: string): string[] => text.split(/[^A-Za-z0-9]+/).filter(Boolean);

/** The most listings that may crowd the search when the question is not about listings. */
const OFF_TOPIC_SLOTS = 2;

/**
 * Evidence items for the search tool: stored rows only. A name matches on a whole word that is not a common word
 * or a company ending; a ticker matches only as a whole word, and where the ticker is also an everyday word the
 * question must write it in capitals. A failed read is said as one item, and only when the question is about listings.
 */
export function ipoEvidence(data: IpoDataset, query: string, limit = 6): IpoEvidenceItem[] {
  if (data.source === 'sample') return [];
  const asked = words(query);
  if (asked.length === 0) return [];
  const lower = asked.map((w) => w.toLowerCase());
  const asksListings = lower.some((t) => ASKS.includes(t));
  if (data.source === 'unavailable') {
    return asksListings ? [{ id: 'ipo:read-failed', text: "Listings couldn't be read just now; that is not the same as there being none." }] : [];
  }
  const picked = pick(data);
  const nameTerms = new Set(lower.filter((t) => t.length > 2 && !COMMON.has(t)));
  const matches = (i: IpoCompany): boolean => {
    const symbol = i.symbol.toLowerCase();
    const tickerHit = asked.some((w) => w.toLowerCase() === symbol && (!COMMON.has(symbol) || w === w.toUpperCase()));
    const nameHit = words(i.companyName.toLowerCase()).some((w) => !COMMON.has(w) && nameTerms.has(w));
    return tickerHit || nameHit || (asksListings && picked.includes(i));
  };
  return data.ipos
    .filter(matches)
    .slice(0, asksListings ? limit : Math.min(limit, OFF_TOPIC_SLOTS))
    .map((i) => ({ id: `ipo:${i.symbol}`, text: ipoFact(i, data) }));
}
