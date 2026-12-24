import { WORLD_INSTRUMENTS, type InstrumentKind } from '@/lib/world/instruments';

const KINDS: Record<string, string> = { theme: 'theme', sector: 'sector', index: 'index', ticker: 'name', symbol: 'name', commodity: 'commodity' };

/**
 * A stored subject code in words: "theme:semiconductors:us" reads "Semiconductors (theme, US)". Only the
 * kind:name[:region] shape is touched; anything else shows exactly as stored.
 */
export function subjectWords(code: unknown): string {
  if (typeof code !== 'string') return code == null ? '-' : String(code);
  const [kind, name, region, ...rest] = code.split(':');
  if (!kind || !name || rest.length || !(kind in KINDS)) return code;
  const words = name.replace(/[-_]+/g, ' ').trim();
  const shown = KINDS[kind] === 'name' ? words.toUpperCase() : words.charAt(0).toUpperCase() + words.slice(1);
  return `${shown} (${[KINDS[kind], region ? region.toUpperCase() : ''].filter(Boolean).join(', ')})`;
}

// The short codes a subject carries ("theme:semiconductors:us") and the region names a row is stored under ("asia").
const REGIONS: Record<string, string> = {
  us: 'United States', au: 'Australia', uk: 'United Kingdom', eu: 'Europe', global: 'Global',
  asia: 'Asia', europe: 'Europe', australia: 'Australia',
};

/**
 * A market gauge stored by its Yahoo code ("^TWII", "ES=F"), with the name a reader knows it by. A share or
 * a fund is left out on purpose: its code is a ticker a reader types, and it may be a scanned company.
 */
const GAUGE_KIND: Partial<Record<InstrumentKind, string>> = { index: 'Index', future: 'Futures', rate: 'Rate', fx: 'Currency', commodity: 'Commodity', crypto: 'Crypto', volatility: 'Volatility' };
const GAUGES = new Map(WORLD_INSTRUMENTS.filter((i) => GAUGE_KIND[i.kind]).map((i) => [i.symbol.toUpperCase(), i] as const));

/** A region code in words ("us" reads "United States"); an unknown code shows upper-cased. */
export function regionWords(code: unknown): string {
  if (typeof code !== 'string' || !code) return '';
  return REGIONS[code.toLowerCase()] ?? code.toUpperCase();
}

/**
 * A stored subject split for a row: its name, what kind of thing it is, and its region in words. `code` is
 * set only where the name replaces a stored code (an index reads "Taiex", stored as "^TWII").
 */
export function subjectParts(code: unknown, region?: unknown): { name: string; kind: string; region: string; code?: string } {
  const [kind, name, code3, ...rest] = typeof code === 'string' ? code.split(':') : [];
  if (typeof code === 'string' && kind && name && !rest.length && kind in KINDS) {
    const words = name.replace(/[-_]+/g, ' ').trim();
    return {
      name: KINDS[kind] === 'name' ? words.toUpperCase() : words.charAt(0).toUpperCase() + words.slice(1),
      kind: KINDS[kind] === 'name' ? '' : KINDS[kind]!.charAt(0).toUpperCase() + KINDS[kind]!.slice(1),
      region: regionWords(code3 ?? region),
    };
  }
  const gauge = typeof code === 'string' ? GAUGES.get(code.toUpperCase()) : undefined;
  if (gauge) return { name: gauge.label, kind: GAUGE_KIND[gauge.kind]!, region: regionWords(region), code: gauge.symbol };
  return { name: typeof code === 'string' && code ? code : '-', kind: '', region: regionWords(region) };
}
