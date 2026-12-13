/**
 * What a ticker is, in words a friend would follow: "TXN - Texas Instruments, chips". One lookup for
 * the chat and the screens. Every scanned name has its own words here (a test fails when one is
 * missing); other tickers take the weekly reference list's name and industry, and say nothing about a
 * company Lyra does not hold them for.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { SCANNED_NAMES } from './sec/names';
import { SEED_ASX_TICKERS, UNIVERSE_TICKERS } from './universe';

export interface TickerWords {
  symbol: string;
  /** Null when Lyra holds no name for it. */
  name: string | null;
  /** A few plain words on what the company does; null when unknown. */
  what: string | null;
}

export const SCANNED_WHAT: Readonly<Record<string, string>> = {
  ADBE: 'design software', AMD: 'chips', GOOGL: 'search and ads', GOOG: 'search and ads', ADI: 'chips', AAPL: 'phones and computers',
  AMAT: 'chip-making machines', APP: 'app advertising software', ARM: 'chip designs', ASML: 'chip-making machines', AVGO: 'chips',
  CDNS: 'chip design software', CSCO: 'networking gear', CTSH: 'IT services', DDOG: 'software monitoring', FTNT: 'cybersecurity',
  INTC: 'chips', INTU: 'tax and accounting software', KLAC: 'chip-making machines', LRCX: 'chip-making machines', MAR: 'hotels',
  MCHP: 'chips', MDB: 'database software', META: 'social media', MRVL: 'chips', MSFT: 'software and cloud', MU: 'memory chips',
  NFLX: 'streaming', NVDA: 'AI chips', NXPI: 'chips', ON: 'chips', ORCL: 'database and cloud software', PANW: 'cybersecurity',
  PYPL: 'payments', QCOM: 'phone chips', ROP: 'specialist business software', SNPS: 'chip design software', TEAM: 'teamwork software',
  TSLA: 'electric cars', TXN: 'chips', WDAY: 'HR and finance software', WDC: 'data storage', ZS: 'cybersecurity', CRWD: 'cybersecurity',
  SNOW: 'cloud data', NOW: 'workflow software', CRM: 'sales software', SHOP: 'online shop software', UBER: 'rides and delivery',
  POWL: 'electrical equipment', APLD: 'data centres', LUNR: 'moon landers and space services', RDW: 'space equipment',
  BKSY: 'satellite imagery', FLNC: 'battery storage', LEU: 'nuclear fuel', UUUU: 'uranium', NB: 'critical minerals',
  CAMT: 'chip inspection machines', ONDS: 'drones', HSAI: 'laser sensors for cars', SERV: 'delivery robots', RGTI: 'quantum computers',
};

/** The reference list's industry words are Finnhub's; only the ones a friend would stumble on are reworded. */
const PLAIN_INDUSTRY: Readonly<Record<string, string>> = {
  semiconductors: 'chips',
  'metals & mining': 'mining',
  'life sciences tools & services': 'lab tools and services',
  'consumer products': 'household goods',
  'aerospace & defense': 'aerospace and defence',
};

const plain = (industry: string): string | null => {
  const key = industry.trim().toLowerCase();
  return key && key !== 'n/a' ? (PLAIN_INDUSTRY[key] ?? key.replace(/&/g, 'and')) : null;
};

const NAMES = new Map<string, string>([
  ...[...UNIVERSE_TICKERS, ...SEED_ASX_TICKERS].map(({ symbol, name }) => [symbol, name] as const),
  ...SCANNED_NAMES,
]);

/** Without a database: the names and words that ship with the app. */
export function tickerWords(symbol: string): TickerWords {
  const key = symbol.trim().toUpperCase();
  return { symbol: key, name: NAMES.get(key) ?? null, what: SCANNED_WHAT[key] ?? null };
}

/**
 * The same, filling the gaps from the reference list in one read. A failed or missing read leaves the
 * gaps as null; it never guesses.
 */
export async function describeTickers(symbols: readonly string[], client: SupabaseClient | null): Promise<TickerWords[]> {
  const known = symbols.map(tickerWords);
  const gaps = [...new Set(known.filter((entry) => !entry.name || !entry.what).map((entry) => entry.symbol))];
  if (!client || !gaps.length) return known;
  const { data, error } = await client.from('reference_stocks').select('symbol, name, industry').in('symbol', gaps.slice(0, 200));
  if (error) return known;
  const rows = new Map((data ?? []).map((row: Record<string, unknown>) => [String(row.symbol), row]));
  return known.map((entry) => {
    const row = rows.get(entry.symbol);
    if (!row) return entry;
    return {
      ...entry,
      name: entry.name ?? (row.name ? String(row.name) : null),
      what: entry.what ?? (row.industry ? plain(String(row.industry)) : null),
    };
  });
}
