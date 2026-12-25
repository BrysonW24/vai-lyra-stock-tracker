/**
 * The bundled starter list for the ticker type-ahead. The real list is the weekly reference list
 * (`reference_stocks`, built by workers/reference_stocks from Finnhub and read through
 * /api/reference/stocks); this file is what answers before that table exists, offline, and while a
 * lookup is in flight. This is NOT the scan set: some of these names are not scored (the type-ahead marks which, once the live scan can say).
 * Used to power type-ahead in the ticker lookup: as the user types, we suggest matches from this list so the
 * common picks are one tap. A symbol NOT in the latest scan resolves to the ticker
 * page's honest "not scanned yet" state - Lyra scans a focused universe and does not
 * fabricate a score for a name it did not measure (there is no on-demand single-ticker
 * fetch; coverage comes from the scheduled scan of this set).
 */
export interface UniverseTicker {
  symbol: string;
  name: string;
  /** From the reference list only: in millions of the listing currency. */
  marketCapM?: number | null;
  /** The same size in US dollars, only where that is known: the one figure two companies may be ordered by. */
  marketCapUsdM?: number | null;
  /** From the reference list only: the company's website host, for its logo. */
  domain?: string | null;
  exchange?: string | null;
  currency?: string | null;
  /** Whether Lyra scores this name today; undefined when no live scan could say. */
  scored?: boolean;
}

/** A few ASX names so Australian users find their own market before the reference list is switched on. */
export const SEED_ASX_TICKERS: UniverseTicker[] = [
  { symbol: 'CBA.AX', name: 'Commonwealth Bank of Australia', exchange: 'ASX', currency: 'AUD' },
  { symbol: 'BHP.AX', name: 'BHP Group', exchange: 'ASX', currency: 'AUD' },
  { symbol: 'CSL.AX', name: 'CSL', exchange: 'ASX', currency: 'AUD' },
  { symbol: 'WBC.AX', name: 'Westpac Banking', exchange: 'ASX', currency: 'AUD' },
  { symbol: 'NAB.AX', name: 'National Australia Bank', exchange: 'ASX', currency: 'AUD' },
  { symbol: 'ANZ.AX', name: 'ANZ Group', exchange: 'ASX', currency: 'AUD' },
  { symbol: 'WES.AX', name: 'Wesfarmers', exchange: 'ASX', currency: 'AUD' },
  { symbol: 'MQG.AX', name: 'Macquarie Group', exchange: 'ASX', currency: 'AUD' },
  { symbol: 'FMG.AX', name: 'Fortescue', exchange: 'ASX', currency: 'AUD' },
  { symbol: 'TLS.AX', name: 'Telstra Group', exchange: 'ASX', currency: 'AUD' },
];

export const UNIVERSE_TICKERS: UniverseTicker[] = [
  { symbol: 'AAPL', name: 'Apple' },
  { symbol: 'ABBN.SW', name: 'ABB Ltd' },
  { symbol: 'AMD', name: 'Advanced Micro Devices' },
  { symbol: 'AMZN', name: 'Amazon' },
  { symbol: 'ARM', name: 'Arm Holdings' },
  { symbol: 'ASML', name: 'ASML Holding' },
  { symbol: 'AVGO', name: 'Broadcom' },
  { symbol: 'AXP', name: 'American Express' },
  { symbol: 'BHP', name: 'BHP Group', exchange: 'NYSE', currency: 'USD' },
  { symbol: 'BILL', name: 'BILL Holdings' },
  { symbol: 'CHKP', name: 'Check Point Software' },
  { symbol: 'CLSK', name: 'CleanSpark' },
  { symbol: 'COIN', name: 'Coinbase' },
  { symbol: 'CRM', name: 'Salesforce' },
  { symbol: 'CRWD', name: 'CrowdStrike' },
  { symbol: 'DBX', name: 'Dropbox' },
  { symbol: 'DDOG', name: 'Datadog' },
  { symbol: 'DT', name: 'Dynatrace' },
  { symbol: 'EBAY', name: 'eBay' },
  { symbol: 'FTNT', name: 'Fortinet' },
  { symbol: 'GOOG', name: 'Alphabet (Class C)' },
  { symbol: 'GOOGL', name: 'Alphabet (Class A)' },
  { symbol: 'ISRG', name: 'Intuitive Surgical' },
  { symbol: 'LRCX', name: 'Lam Research' },
  { symbol: 'MELI', name: 'MercadoLibre' },
  { symbol: 'META', name: 'Meta Platforms' },
  { symbol: 'MRCY', name: 'Mercury Systems' },
  { symbol: 'MSFT', name: 'Microsoft' },
  { symbol: 'MU', name: 'Micron Technology' },
  { symbol: 'NET', name: 'Cloudflare' },
  { symbol: 'NOW', name: 'ServiceNow' },
  { symbol: 'NUWE', name: 'Nuwellis' },
  { symbol: 'NVDA', name: 'NVIDIA' },
  { symbol: 'PANW', name: 'Palo Alto Networks' },
  { symbol: 'PLTR', name: 'Palantir' },
  { symbol: 'PYPL', name: 'PayPal' },
  { symbol: 'QCOM', name: 'Qualcomm' },
  { symbol: 'SE', name: 'Sea Limited' },
  { symbol: 'SHOP', name: 'Shopify' },
  { symbol: 'SMCI', name: 'Super Micro Computer' },
  { symbol: 'SNOW', name: 'Snowflake' },
  { symbol: 'SOFI', name: 'SoFi Technologies' },
  { symbol: 'XYZ', name: 'Block' },
  { symbol: 'TSLA', name: 'Tesla' },
  { symbol: 'TSM', name: 'Taiwan Semiconductor' },
  { symbol: 'UBER', name: 'Uber Technologies' },
  { symbol: 'UPST', name: 'Upstart' },
  { symbol: 'ZS', name: 'Zscaler' },
];

/** Where a match stands among equals: a size known in US dollars, then one in another currency, then no size. */
const sizeGroup = (t: UniverseTicker): 0 | 1 | 2 => (t.marketCapUsdM ? 0 : t.marketCapM && t.currency ? 1 : 2);

/**
 * Biggest company first among equal matches, never by comparing two currencies: the raw figure put yen and rupiah
 * companies above larger US ones. Sizes in another currency follow, each currency by itself, and names with no size last.
 */
function bySize(a: UniverseTicker, b: UniverseTicker): number {
  const group = sizeGroup(a);
  if (group !== sizeGroup(b)) return group - sizeGroup(b);
  const bySymbol = a.symbol.localeCompare(b.symbol);
  if (group === 0) return b.marketCapUsdM! - a.marketCapUsdM! || bySymbol;
  if (group === 1) return a.currency!.localeCompare(b.currency!) || b.marketCapM! - a.marketCapM! || bySymbol;
  return bySymbol;
}

/**
 * Type-ahead search, relevance-ranked so the obvious pick is first:
 *   exact symbol > symbol prefix (shorter wins) > name starts > name word-start > symbol/name contains.
 * Strips a leading "$" and any exchange suffix (e.g. .AX) the user might type, and is case-insensitive.
 * E.g. "s" -> SE/SHOP/SNAP..., "sales" -> Salesforce, "micro" -> Micron / Super Micro / Microsoft.
 */
export function rankTickers(list: UniverseTicker[], query: string, limit = 7): UniverseTicker[] {
  const q = query
    .trim()
    .toUpperCase()
    .replace(/^\$/, '')
    .replace(/\.(AX|US|NYSE|NASDAQ)$/i, '');
  if (!q) return [];
  const scored = list.map((t) => {
    const full = t.symbol.toUpperCase();
    // "CBA.AX" is found by typing CBA, and "ABBN.SW" by typing it whole: rank on whichever form matches.
    const bare = full.replace(/\.[A-Z]{1,3}$/, '');
    const sym = full === q || bare === q ? q : full.startsWith(q) ? full : bare;
    const name = t.name.toUpperCase();
    const nameWords = name.split(/[^A-Z0-9]+/).filter(Boolean);
    let score = -1;
    if (sym === q) score = 1000;
    else if (sym.startsWith(q)) score = 800 - sym.length; // shorter prefix match ranks higher
    else if (name.startsWith(q)) score = 600;
    else if (nameWords.some((w) => w.startsWith(q))) score = 500;
    else if (sym.includes(q)) score = 300;
    else if (name.includes(q)) score = 200;
    return { t, score };
  })
    .filter((x) => x.score >= 0)
    .sort((a, b) => b.score - a.score || bySize(a.t, b.t));
  return scored.slice(0, limit).map((x) => x.t);
}

/**
 * The listings of ONE company that a bare typed symbol could mean: "bhp" matches BHP (New York, US dollars)
 * and BHP.AX (Sydney, Australian dollars). Two or more means the reader must choose; Lyra never picks the
 * New York one for an Australian book by default. A symbol typed with its suffix (BHP.AX) is never ambiguous.
 */
export function ambiguousListings(typed: string, suggestions: UniverseTicker[]): UniverseTicker[] {
  const q = typed.trim().toUpperCase();
  if (!q || /\.[A-Z]{1,3}$/.test(q)) return [];
  const same = suggestions.filter((t) => t.symbol.toUpperCase().replace(/\.[A-Z]{1,3}$/, '') === q);
  return new Set(same.map((t) => t.symbol.toUpperCase())).size > 1 ? same : [];
}

/** The bundled starter list only. Components use `useUniverseSearch`, which adds the reference list. */
export function searchUniverse(query: string, limit = 7): UniverseTicker[] {
  return rankTickers([...UNIVERSE_TICKERS, ...SEED_ASX_TICKERS], query, limit);
}
