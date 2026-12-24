/**
 * One plain sector per stock, US and ASX, from a checked-in list (sectors.json). No request and no table.
 *
 * In this order: a sector set by hand, with its reason; the sector column of Wikipedia's S&P 500 or S&P/ASX 200 table;
 * the industry code the company registered with SEC. A name in none of them has no sector, and a screen says so.
 * Only codes that sort companies cleanly are listed: 7370, for one, holds both Meta and cloud companies.
 *
 * Wikipedia's text is CC BY-SA 4.0, so a screen that shows a sector shows SECTOR_CREDIT. The eleven groups are S&P and
 * MSCI's scheme as Wikipedia reports it; the names here are Lyra's own. The list is read again by hand (`readOn`): the
 * two indexes change a few members a quarter, and a company that leaves keeps its sector until then.
 */
import list from '@/lib/market/sectors.json';

export const SECTOR_NAMES = {
  technology: 'Technology',
  communication: 'Communication',
  consumer: 'Consumer',
  everyday: 'Everyday goods',
  financials: 'Financials',
  health: 'Health',
  industrials: 'Industrials',
  energy: 'Energy',
  materials: 'Materials',
  utilities: 'Utilities',
  property: 'Property',
} as const;
export type SectorId = keyof typeof SECTOR_NAMES;

export interface Sector {
  id: SectorId;
  name: string;
  from: 'wikipedia' | 'sec' | 'hand';
}

const wikiPage = (title: string) => `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(' ', '_'))}`;

/** Show this beside any sector: the licence asks for it. */
export const SECTOR_CREDIT = {
  words: 'Sectors: Wikipedia (CC BY-SA 4.0) and SEC industry codes',
  licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
  pages: [wikiPage(list.wikipedia.us.page), wikiPage(list.wikipedia.asx.page)],
  readOn: list.readOn,
} as const;

const isSector = (id: string | undefined): id is SectorId => id !== undefined && Object.hasOwn(SECTOR_NAMES, id);

const found = new Map<string, Sector>();
const add = (symbol: string, id: string | undefined, from: Sector['from']) => {
  if (isSector(id)) found.set(symbol, { id, name: SECTOR_NAMES[id], from });
};
const codes = new Map<string, string>(Object.entries(list.sec.codes));
// The last one written wins, so the weakest source goes first.
for (const [symbol, code] of Object.entries(list.sec.companies)) add(symbol, codes.get(code), 'sec');
for (const [id, symbols] of Object.entries(list.wikipedia.us.sectors)) for (const symbol of symbols.split(' ')) add(symbol, id, 'wikipedia');
for (const [id, symbols] of Object.entries(list.wikipedia.asx.sectors)) for (const code of symbols.split(' ')) add(`${code}.AX`, id, 'wikipedia');
for (const [symbol, { sector }] of Object.entries(list.byHand)) add(symbol, sector, 'hand');

/** "CBA.AX" and "NVDA" as Lyra writes them; "BRK.B" and "BRK-B" are the same company. Null when no source gives a sector. */
export function sectorOf(symbol: string): Sector | null {
  const upper = symbol.trim().toUpperCase();
  return found.get(upper.endsWith('.AX') ? upper : upper.replace('.', '-')) ?? null;
}
