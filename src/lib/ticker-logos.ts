/**
 * Logo routing - the single source of truth for turning a ticker (or any domain)
 * into a logo URL, used everywhere a company mark is surfaced.
 *
 * Resolution order for a ticker (best first):
 *   1. a curated local override under /public/logos (most reliable, offline-safe)
 *   2. the self-hosted logo from the manifest (fetched once by scripts/fetch-ticker-logos.mjs)
 *   3. (caller) a deterministic coloured letter badge
 *
 * Always render through the shared `TickerLogo` component so the fallback chain and
 * contrast-safe chip are applied consistently - never hand-roll a favicon <img>.
 */
import logoManifest from '@/lib/generated/ticker-logo-manifest.json';
import logoSources from '@/lib/generated/ticker-logo-sources.json';

/** Known company domains, including names without a stored logo. */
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
 * Curated overrides for tickers whose stored mark is poor or missing. To add one: drop a file at
 * `public/logos/<file>` and map the ticker here, e.g. `AMD: '/logos/amd.svg'`.
 * The contrast-safe chip in TickerLogo already handles dark marks.
 */
const LOGO_OVERRIDES: Record<string, string> = {};

/** Resolve a ticker to its company domain, or null if unknown. */
export function tickerDomain(symbol: string): string | null {
  return TICKER_DOMAINS[symbol.toUpperCase()] ?? null;
}

/**
 * Ordered logo source URLs for a ticker, best first (override, then hosted mark). Callers
 * try each in order and fall back to a letter badge when the list is exhausted. Empty
 * when the ticker is unknown and has no override.
 */
export function tickerLogoSources(symbol: string, _size = 32): string[] {
  const key = symbol.toUpperCase();
  const sources: string[] = [];
  if (LOGO_OVERRIDES[key]) sources.push(LOGO_OVERRIDES[key]);
  // Self-hosted, fetched once by scripts/fetch-ticker-logos.mjs.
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

/**
 * The letters a logo box shows when Lyra holds no mark for a ticker: the first two of the ticker
 * itself, without its exchange ending ("CBA.AX" gives "CB", "BRK-B" gives "BR").
 */
export function logoLetters(symbol: string): string {
  return symbol.toUpperCase().split('.')[0].replace(/[^A-Z0-9]/g, '').slice(0, 2);
}

/** A broker Lyra reads a file from, as `src/lib/portfolio-import/parse.ts` names it. */
export type LogoBroker = 'commsec' | 'stake' | 'ibkr';

/** The letters a broker's box shows while Lyra holds no mark for it. */
export const BROKER_LETTERS: Record<LogoBroker, string> = { commsec: 'CS', stake: 'ST', ibkr: 'IB' };

/**
 * A broker's own mark, as one of Lyra's files under /public/logos. Empty on purpose: none of the
 * three publishes terms that allow showing its mark, so a file goes in here only with that broker's
 * written yes. Until then the box shows the broker's letters.
 */
const BROKER_LOGOS: Partial<Record<LogoBroker, string>> = {};

/**
 * True once any stored company logo came from Logo.dev (the fetch job records where each file came
 * from). Logo.dev's free plan asks for a visible link on a public page; the link is shown from the
 * first such file, and not before, so the page never credits a source it is not using.
 */
export function showsLogoDevMarks(sources: Record<string, { source?: string }> = logoSources): boolean {
  return Object.values(sources).some((entry) => entry?.source === 'logo.dev');
}

/** Ordered logo files for a broker, best first. Empty when Lyra holds none. */
export function brokerLogoSources(broker: LogoBroker): string[] {
  const hosted = BROKER_LOGOS[broker];
  return hosted ? [hosted] : [];
}

/** The full set of known ticker symbols, sorted - for autocomplete / suggestions. */
export function allTickerSymbols(): string[] {
  return Object.keys(TICKER_DOMAINS).sort();
}
