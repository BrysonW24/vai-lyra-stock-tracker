const KINDS: Record<string, string> = { theme: 'theme', sector: 'sector', index: 'index', ticker: 'name', symbol: 'name', commodity: 'commodity' };

/** A list's own entry for a stored word. A word spelled like something every object has ("constructor") is not in the list. */
const own = <T,>(list: Record<string, T> | undefined, key: string): T | undefined => (list && Object.hasOwn(list, key) ? list[key] : undefined);

/**
 * A stored subject code in words: "theme:semiconductors:us" reads "Semiconductors (theme, US)". Only the
 * kind:name[:region] shape is touched; anything else shows exactly as stored.
 */
export function subjectWords(code: unknown): string {
  if (typeof code !== 'string') return code == null ? '-' : String(code);
  const [kind, name, region, ...rest] = code.split(':');
  const kindWord = kind ? own(KINDS, kind) : undefined;
  if (!kindWord || !name || rest.length) return code;
  const words = name.replace(/[-_]+/g, ' ').trim();
  const shown = kindWord === 'name' ? words.toUpperCase() : words.charAt(0).toUpperCase() + words.slice(1);
  return `${shown} (${[kindWord, region ? region.toUpperCase() : ''].filter(Boolean).join(', ')})`;
}

const REGIONS: Record<string, string> = {
  us: 'United States', au: 'Australia', uk: 'United Kingdom', eu: 'Europe', global: 'Global',
  // The market-events job files an index under the session it trades in.
  asia: 'Asia', europe: 'Europe', australia: 'Australia',
};

/** What an ex-dividend notice says when its ticker could not be checked (lib/market/ex-dividend-notices.ts). */
export const COMPANY_NOT_CHECKED = 'Lyra could not check that this ticker is still the same company.';

/** A region code in words ("us" reads "United States"); an unknown code shows upper-cased. */
export function regionWords(code: unknown): string {
  if (typeof code !== 'string' || !code) return '';
  return own(REGIONS, code.toLowerCase()) ?? code.toUpperCase();
}

/** An index by the code it is stored under ("^TWII"): the name a reader knows it by and the market it trades for. */
export type IndexNames = Record<string, { name: string; market: string }>;

/**
 * A stored subject split for a row: its name, what kind of thing it is, and its region in words. An index
 * is stored as its bare price-feed code; with `indexes` it reads as its name and market ("Taiex", "Taiwan").
 * One the list does not know keeps its code and still says it is an index, never a company.
 */
export function subjectParts(code: unknown, region?: unknown, indexes?: IndexNames): { name: string; kind: string; region: string } {
  const known = typeof code === 'string' ? own(indexes, code) : undefined;
  // Most index codes start with a caret; a few (Shanghai's "000001.SS") are known only by the list.
  if (typeof code === 'string' && (known || code.startsWith('^'))) {
    return { name: known?.name ?? code, kind: 'Index', region: known?.market || regionWords(region) };
  }
  const [kind, name, code3, ...rest] = typeof code === 'string' ? code.split(':') : [];
  const kindWord = kind ? own(KINDS, kind) : undefined;
  if (typeof code === 'string' && kindWord && name && !rest.length) {
    const words = name.replace(/[-_]+/g, ' ').trim();
    return {
      name: kindWord === 'name' ? words.toUpperCase() : words.charAt(0).toUpperCase() + words.slice(1),
      kind: kindWord === 'name' ? '' : kindWord.charAt(0).toUpperCase() + kindWord.slice(1),
      region: regionWords(code3 ?? region),
    };
  }
  return { name: typeof code === 'string' && code ? code : '-', kind: '', region: regionWords(region) };
}
