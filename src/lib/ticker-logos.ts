/**
 * Logo routing - the single source of truth for turning a ticker (or any domain)
 * into a logo URL, used everywhere a company mark is surfaced.
 *
 * Resolution order for a ticker (best first):
 *   1. a curated local override under /public/logos (most reliable, offline-safe)
 *   2. the self-hosted logo from the manifest (Finnhub profile, fetched once)
 *   3. (caller) a deterministic coloured letter badge
 *
 * Always render through the shared `TickerLogo` component so the fallback chain and
 * contrast-safe chip are applied consistently - never hand-roll a favicon <img>.
 */
import logoManifest from '@/lib/generated/ticker-logo-manifest.json';

/**
 * The favicon service answers HTTP 404 (with a plain globe) for a domain it has no icon for, and the
 * browser logs "Failed to load resource: 404" for every one on the page (row 625: /radar). Checked live
 * 11 Dec: these four need the exact host the service has an icon for. Re-check a new name with
 * `curl -s -o /dev/null -w "%{http_code}" "https://www.google.com/s2/favicons?domain=<host>&sz=32"` - it must be 200.
 */
const TICKER_DOMAINS: Record<string, string> = {
  // Mega-cap platforms
  AAPL: 'apple.com', MSFT: 'microsoft.com', GOOGL: 'abc.xyz', GOOG: 'abc.xyz',
  META: 'meta.com', AMZN: 'amazon.com',
  // AI infrastructure / compute / networking
  NVDA: 'nvidia.com', AVGO: 'broadcom.com', TSM: 'tsmc.com', PLTR: 'palantir.com',
  SMCI: 'supermicro.com', DELL: 'dell.com', ANET: 'arista.com', CRWV: 'coreweave.com',
  NBIS: 'nebius.com', VRT: 'vertiv.com',
  // Semiconductors / equipment
  AMD: 'amd.com', INTC: 'intel.com', MU: 'micron.com', QCOM: 'qualcomm.com',
  TXN: 'ti.com', AMAT: 'appliedmaterials.com', LRCX: 'lamresearch.com', KLAC: 'kla.com',
  ASML: 'asml.com', ARM: 'arm.com', MRVL: 'marvell.com', NXPI: 'nxp.com', ADI: 'analog.com',
  MCHP: 'microchip.com', ON: 'onsemi.com', SWKS: 'skyworksinc.com',
  GFS: 'gf.com', WOLF: 'wolfspeed.com', ENTG: 'entegris.com', TER: 'teradyne.com', COHR: 'coherent.com',
  // Software
  CRM: 'salesforce.com', ADBE: 'adobe.com', NOW: 'servicenow.com', INTU: 'intuit.com',
  TEAM: 'atlassian.com', WDAY: 'workday.com', MDB: 'mongodb.com', SHOP: 'shopify.com',
  CDNS: 'cadence.com', SNPS: 'www.synopsys.com', APP: 'applovin.com', IBM: 'ibm.com',
  ADSK: 'autodesk.com', PTC: 'ptc.com', HUBS: 'hubspot.com',
  DOCU: 'docusign.com', GTLB: 'gitlab.com', PATH: 'uipath.com', AI: 'c3.ai',
  TWLO: 'twilio.com', ZM: 'zoom.us', DBX: 'dropbox.com', CTSH: 'cognizant.com', ROP: 'www.ropertech.com',
  // Cloud & data
  SNOW: 'snowflake.com', DDOG: 'datadoghq.com', NET: 'cloudflare.com', ESTC: 'elastic.co',
  P: 'purestorage.com', NTAP: 'netapp.com', DOCN: 'digitalocean.com',
  ORCL: 'oracle.com', CSCO: 'cisco.com', WDC: 'westerndigital.com',
  // Cybersecurity
  PANW: 'www.paloaltonetworks.com', CRWD: 'crowdstrike.com', FTNT: 'fortinet.com', ZS: 'zscaler.com',
  S: 'sentinelone.com', OKTA: 'okta.com', QLYS: 'blog.qualys.com',
  TENB: 'tenable.com', RPD: 'rapid7.com', VRNS: 'varonis.com', AKAM: 'akamai.com',
  // Consumer internet
  NFLX: 'netflix.com', UBER: 'uber.com', TSLA: 'tesla.com', DASH: 'doordash.com',
  ABNB: 'airbnb.com', RBLX: 'roblox.com', SPOT: 'spotify.com', PINS: 'pinterest.com',
  SNAP: 'snap.com', RDDT: 'redditinc.com', MAR: 'marriott.com',
  // Fintech
  PYPL: 'paypal.com', COIN: 'coinbase.com', HOOD: 'robinhood.com', XYZ: 'block.xyz',
  AFRM: 'affirm.com', SOFI: 'sofi.com',
};

/**
 * Curated overrides for tickers whose live favicon is poor (low-contrast, wrong, or
 * missing). A local asset wins over the favicon service. To add one: drop a file at
 * `public/logos/<file>` and map the ticker here, e.g. `AMD: '/logos/amd.svg'`.
 * The contrast-safe chip in TickerLogo already rescues dark favicons (like AMD's), so
 * an override is only needed when the favicon itself is wrong or unavailable.
 */
const LOGO_OVERRIDES: Record<string, string> = {};

/** Snap a requested pixel size to a favicon resolution the service actually serves. */
function faviconSize(size: number): number {
  if (size <= 16) return 32;
  if (size <= 32) return 64;
  return 128;
}

/** Favicon URL for any domain at a given on-screen size. Shared by channel/exchange marks too. */
export function faviconUrl(domain: string, size = 32): string {
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=${faviconSize(size)}`;
}

/** Resolve a ticker to its company domain, or null if unknown. */
export function tickerDomain(symbol: string): string | null {
  return TICKER_DOMAINS[symbol.toUpperCase()] ?? null;
}

/**
 * Ordered logo source URLs for a ticker, best first (override, then favicon). Callers
 * try each in order and fall back to a letter badge when the list is exhausted. Empty
 * when the ticker is unknown and has no override.
 */
export function tickerLogoSources(symbol: string, _size = 32): string[] {
  const key = symbol.toUpperCase();
  const sources: string[] = [];
  if (LOGO_OVERRIDES[key]) sources.push(LOGO_OVERRIDES[key]);
  // Self-hosted, fetched once from Finnhub's company profile (scripts/fetch-ticker-logos.mjs).
  const hosted = (logoManifest as Record<string, string>)[key];
  if (hosted) {
    sources.push(hosted);
    return sources; // a self-hosted mark needs no third-party call; the letter badge is the fallback
  }
  // No third-party call from the reader's browser: a ticker with no stored logo gets the letter badge.
  return sources;
}

/** Single best logo URL for a ticker, or null - for callers that don't need the fallback chain. */
export function tickerLogoUrl(symbol: string, size = 32): string | null {
  return tickerLogoSources(symbol, size)[0] ?? null;
}

/** The full set of known ticker symbols, sorted - for autocomplete / suggestions. */
export function allTickerSymbols(): string[] {
  return Object.keys(TICKER_DOMAINS).sort();
}
