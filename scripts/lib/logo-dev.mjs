// What fetch-ticker-logos.mjs knows about Logo.dev, kept apart from the network so it can be tested.
// The contract is Logo.dev's own docs as read on 24 Dec 2026 (docs/platform/self-hosting,
// docs/api-reference/logos/get-a-logo, docs/platform/errors). It has not been run against the live
// service: the first real run is the check.
import { allowedLogoUrl } from './logo-checks.mjs';

/** The one route the job calls. It takes the secret key; a browser never calls it. */
export const LOGO_DEV_LOOKUP = 'https://api.logo.dev/v2/brands/logo';
/** The host a looked-up logo is downloaded from, on a signed address that lasts about a day. */
export const LOGO_DEV_HOSTS = ['img.logo.dev'];
/** The size stored: four times the kit's largest box (48px), so it is sharp on any screen. */
export const STORED_SIZE = 192;
/**
 * Lookups in one run. A lookup that finds a logo costs 2 credits and the free month is about 500,
 * so 200 lookups can never use more than 400: one run stays inside the free month.
 */
export const DEFAULT_LIMIT = 200;
export const SOURCE = 'logo.dev';

/** A Logo.dev secret key. The publishable key (pk_) is for the picture host and is refused here. */
export function validSecretKey(key) {
  return typeof key === 'string' && /^sk_\S+$/.test(key);
}

/** The lookup address for a ticker. A bare symbol is a US listing; an ASX one ends in .AX. */
export function lookupUrl(ticker) {
  const url = new URL(LOGO_DEV_LOOKUP);
  url.searchParams.set('ticker', ticker);
  return url;
}

/**
 * The download address for a lookup's answer, or null when it is not one of Logo.dev's signed
 * assets over https. Asks for a webp at the stored size, as Logo.dev's own example sets them.
 */
export function downloadUrl(raw) {
  const url = allowedLogoUrl(raw, LOGO_DEV_HOSTS);
  if (!url || !url.pathname.startsWith('/assets/')) return null;
  url.searchParams.set('format', 'webp');
  url.searchParams.set('size', String(STORED_SIZE));
  return url;
}

const seconds = (value) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.min(Math.ceil(n), 120) : null;
};

/**
 * What one lookup's answer means for the job.
 *   ready: download `url`, keep `etag` beside the file.
 *   none:  Logo.dev has no logo for this name. Not charged. The box keeps its letters.
 *   later: Logo.dev is still reading this name. Not charged. A later run picks it up.
 *   wait:  too many requests; wait `seconds` and ask once more.
 *   skip:  this name failed; carry on with the next.
 *   stop:  nothing more will work in this run (the key was refused, or the credit is used up).
 */
export function readLookup(status, body, headers = new Headers()) {
  if (status === 200) {
    const data = body?.data;
    if (data?.status === 'ready' && typeof data.url === 'string' && typeof data.etag === 'string' && data.etag) {
      return { kind: 'ready', url: data.url, etag: data.etag };
    }
    return { kind: 'none', why: 'no logo in the answer' };
  }
  if (status === 202) return { kind: 'later', why: 'still being read by Logo.dev' };
  if (status === 404) return { kind: 'none', why: 'Logo.dev has no logo for it' };
  if (status === 401 || status === 403) return { kind: 'stop', why: 'Logo.dev refused the key' };
  if (status === 402) return { kind: 'stop', why: 'the Logo.dev credit for this month is used up' };
  if (status === 429) {
    return { kind: 'wait', seconds: seconds(headers.get('ratelimit-reset')) ?? seconds(headers.get('retry-after')) ?? 60 };
  }
  return { kind: 'skip', why: `Logo.dev answered ${status}` };
}

/**
 * Which names a run looks up. A name already held from Logo.dev is left alone unless `refresh`
 * asks again, so a second run costs nothing for it. Anything past `limit` waits for the next run.
 */
export function planRun({ wanted, sources = {}, limit = DEFAULT_LIMIT, refresh = false }) {
  const names = [...new Set(wanted)];
  const held = names.filter((t) => sources[t]?.source === SOURCE);
  const due = refresh ? names : names.filter((t) => sources[t]?.source !== SOURCE);
  return { lookups: due.slice(0, limit), next: due.slice(limit), held };
}

/** Names whose stored file did not come from Logo.dev: the ones a run is still to replace. */
export function fromAnEarlierSource(manifest, sources = {}) {
  return Object.keys(manifest).filter((t) => sources[t]?.source !== SOURCE).sort();
}
