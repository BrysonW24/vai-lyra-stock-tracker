import type { WorldEventCandidate, WorldEventOrigin } from './world-events';

/** Discovery indexes are not publishers. Their timestamps never become publication times. */
const GDELT = 'https://api.gdeltproject.org/api/v2/doc/doc';
const WIKIPEDIA = 'https://en.wikipedia.org/w/api.php';
const MAX_INDEX_BYTES = 128_000;
const MAX_PAGE_BYTES = 256_000;
const MAX_PUBLISHER_READS = 12;
const TIMEOUT_MS = 4_000;
const REFRESH_BUDGET_MS = 8_000;
const PUBLISHERS = [
  { host: 'reuters.com', id: 'reuters', group: 'thomson-reuters', name: 'Reuters' },
  { host: 'apnews.com', id: 'ap', group: 'associated-press', name: 'Associated Press' },
  { host: 'bbc.com', id: 'bbc', group: 'bbc', name: 'BBC News' },
  { host: 'bbc.co.uk', id: 'bbc', group: 'bbc', name: 'BBC News' },
  { host: 'theguardian.com', id: 'guardian', group: 'guardian-media', name: 'The Guardian' },
  { host: 'cnbc.com', id: 'cnbc', group: 'nbc-universal', name: 'CNBC' },
] as const;

type Fetcher = typeof fetch;
type Index = 'gdelt' | 'wikipedia';
type IndexedLink = { url: string; indexes: Set<Index> };

function publisherFor(raw: string) {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username || url.password || url.pathname === '/') return null;
    return PUBLISHERS.find((publisher) => url.hostname === publisher.host || url.hostname === `www.${publisher.host}`) ?? null;
  } catch { return null; }
}

function linkKey(raw: string): string | null {
  if (!publisherFor(raw)) return null;
  const url = new URL(raw);
  return `${url.hostname.replace(/^www\./, '')}${url.pathname.replace(/\/$/, '')}`;
}

async function boundedText(response: Response, limit: number): Promise<string> {
  if (!response.ok || Number(response.headers.get('content-length') ?? 0) > limit || !response.body) throw new Error('unavailable source');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new Error('source too large');
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(() => undefined); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return new TextDecoder().decode(bytes);
}

function remaining(deadline: number): AbortSignal {
  return AbortSignal.timeout(Math.max(1, Math.min(TIMEOUT_MS, deadline - Date.now())));
}

async function readJson(url: string, fetcher: Fetcher, deadline: number): Promise<unknown> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (url.startsWith(WIKIPEDIA)) headers['User-Agent'] = 'LyraWorldEventLinks/1.0 (https://github.com/BrysonW24/lyra-stock-intelligence/issues)';
  const response = await fetcher(url, { signal: remaining(deadline), headers, cache: 'no-store' });
  return JSON.parse(await boundedText(response, MAX_INDEX_BYTES)) as unknown;
}

export function gdeltLinks(payload: unknown): string[] {
  if (!payload || typeof payload !== 'object') return [];
  const articles = (payload as { articles?: unknown }).articles;
  if (!Array.isArray(articles)) return [];
  return articles.slice(0, 25).map((article) => article && typeof article === 'object' ? (article as { url?: unknown }).url : null)
    .filter((url): url is string => typeof url === 'string' && publisherFor(url) !== null);
}

export function wikipediaLinks(payload: unknown): string[] {
  if (!payload || typeof payload !== 'object') return [];
  const links = (payload as { parse?: { externallinks?: unknown } }).parse?.externallinks;
  if (!Array.isArray(links)) return [];
  return links.slice(0, 100).map((link) => typeof link === 'string' ? link : link && typeof link === 'object' ? (link as { '*': unknown })['*'] : null)
    .filter((url): url is string => typeof url === 'string' && publisherFor(url) !== null);
}

function utcDays(now: Date): string[] {
  return [0, 1].map((offset) => {
    const day = new Date(now.getTime() - offset * 86_400_000);
    const month = new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' }).format(day);
    return `Portal:Current_events/${day.getUTCFullYear()}_${month}_${day.getUTCDate()}`;
  });
}

function htmlEntity(value: string): string {
  return value.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/gi, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}

function meta(html: string, keys: string[]): string | null {
  for (const tag of html.match(/<meta\s+[^>]*>/gi) ?? []) {
    const attributes = new Map<string, string>();
    for (const match of tag.matchAll(/([a-zA-Z:-]+)\s*=\s*(["'])(.*?)\2/g)) attributes.set(match[1]!.toLowerCase(), htmlEntity(match[3]!));
    if (keys.includes(attributes.get('property') ?? '') || keys.includes(attributes.get('name') ?? '')) return attributes.get('content') ?? null;
  }
  return null;
}

export function publisherMetadata(html: string, url: string, readAt: string): WorldEventOrigin | null {
  const publisher = publisherFor(url);
  if (!publisher) return null;
  const headline = meta(html, ['og:title', 'twitter:title'])?.trim();
  const rawTime = meta(html, ['article:published_time', 'datePublished', 'pubdate', 'date']);
  if (!headline || headline.length > 180 || !rawTime || !/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(rawTime) || !/(?:Z|[+-]\d\d:?\d\d)$/.test(rawTime)) return null;
  const parsed = Date.parse(rawTime);
  if (!Number.isFinite(parsed)) return null;
  return { publisherId: publisher.id, publisherGroup: publisher.group, publisherName: publisher.name,
    originalUrl: url, headline, publishedAt: new Date(parsed).toISOString(), readAt };
}

const claimKey = (headline: string) => headline.toLowerCase().replace(/[\p{P}\p{S}]/gu, ' ').replace(/\s+/g, ' ').trim();

/**
 * Called only through the disabled-by-default cached server read. Never reads article bodies into
 * storage or a model prompt. Publisher HTML is bounded, used for metadata, then discarded.
 */
export async function collectWorldEventCandidates(now: Date, fetcher: Fetcher = fetch): Promise<WorldEventCandidate[]> {
  const deadline = Date.now() + REFRESH_BUDGET_MS;
  const gdelt = new URL(GDELT);
  gdelt.search = new URLSearchParams({ query: '("trade agreement" OR "interest rates" OR "oil prices")', mode: 'artlist', format: 'json', maxrecords: '25', timespan: '1d', sort: 'datedesc' }).toString();
  const indexed = new Map<string, IndexedLink>();
  const add = (links: string[], index: Index) => {
    for (const url of links) {
      const key = linkKey(url);
      if (!key) continue;
      const existing = indexed.get(key);
      if (existing) existing.indexes.add(index);
      else indexed.set(key, { url, indexes: new Set([index]) });
    }
  };
  try { add(gdeltLinks(await readJson(gdelt.toString(), fetcher, deadline)), 'gdelt'); } catch { /* no inferred coverage */ }
  for (const page of utcDays(now)) {
    if (Date.now() >= deadline) break;
    const wiki = new URL(WIKIPEDIA);
    wiki.search = new URLSearchParams({ action: 'parse', prop: 'externallinks', page, format: 'json', maxlag: '5' }).toString();
    try { add(wikipediaLinks(await readJson(wiki.toString(), fetcher, deadline)), 'wikipedia'); } catch { /* no inferred coverage */ }
  }
  const readAt = now.toISOString();
  const found: Array<{ origin: WorldEventOrigin; indexes: Set<Index> }> = [];
  const links = Array.from(indexed.values());
  const selected: IndexedLink[] = [];
  const select = (index: Index) => {
    for (const link of links) {
      if (!link.indexes.has(index) || selected.includes(link)) continue;
      selected.push(link);
      if (selected.filter((row) => row.indexes.has(index)).length >= MAX_PUBLISHER_READS / 2) break;
    }
  };
  select('gdelt');
  select('wikipedia');
  for (const link of selected.slice(0, MAX_PUBLISHER_READS)) {
    if (Date.now() >= deadline) break;
    try {
      const response = await fetcher(link.url, { signal: remaining(deadline), headers: { Accept: 'text/html' }, cache: 'no-store', redirect: 'follow' });
      if (linkKey(response.url) !== linkKey(link.url) || !(response.headers.get('content-type') ?? '').includes('text/html')) continue;
      const origin = publisherMetadata(await boundedText(response, MAX_PAGE_BYTES), link.url, readAt);
      if (origin) found.push({ origin, indexes: link.indexes });
    } catch { /* an unavailable publisher cannot supply a claim or publish time */ }
  }
  const byClaim = new Map<string, typeof found>();
  for (const item of found) {
    const key = claimKey(item.origin.headline);
    if (!key) continue;
    byClaim.set(key, [...(byClaim.get(key) ?? []), item]);
  }
  const candidates: WorldEventCandidate[] = [];
  for (const rows of byClaim.values()) {
    const pair = rows.flatMap((first, index) => rows.slice(index + 1).map((second) => [first, second] as const))
      .find(([a, b]) => a.origin.publisherGroup !== b.origin.publisherGroup && a.origin.publisherId !== b.origin.publisherId &&
        (a.indexes.has('gdelt') || b.indexes.has('gdelt')) && (a.indexes.has('wikipedia') || b.indexes.has('wikipedia')));
    if (pair) candidates.push({ origins: pair.map((row) => row.origin) });
    if (candidates.length === 2) break;
  }
  return candidates;
}
