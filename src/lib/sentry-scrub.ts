import type { getClient } from '@sentry/nextjs';
import { pagePattern } from './page-pattern';

/**
 * What must never leave for Sentry: the last step before anything goes, in the browser, on the server and at the edge.
 *
 * The SDK attaches a lot by itself. On this app much of it is private: a request's BODY carries a person's own AI key
 * and conversation, feedback or holdings; an address or its query can name a share; the notes it keeps before an error
 * and its speed timings name an element by its label, and a row's label holds the trade. None of it helps read a stack
 * trace. So each part below is kept from a short list of what is safe, not cut from a list of what isn't: a field a
 * later version of the SDK adds is dropped until someone allows it here.
 *
 * An error's own message is kept, with any address in it cut. Code that throws must not put a person's data in it.
 */
type Fields = Record<string, unknown>;

/** The headers that say what kind of client asked. Every other one, a credential or an address among them, is dropped. */
const SAFE_HEADERS = new Set(['user-agent', 'content-type']);

/** The API route that takes a name, and the sign-in routes that are not pages. */
const NAMED_API = [
  { is: /^\/api\/signals\/[^/]+$/, route: '/api/signals/[symbol]' },
  { is: /^\/api\/trading\/pretend-trades\/[^/]+$/, route: '/api/trading/pretend-trades/[id]' },
  { is: /^\/api\/trading\/pretend-trades\/[^/]+\/prices$/, route: '/api/trading/pretend-trades/[id]/prices' },
];
const SIGN_IN_ROUTES = new Set(['/auth/callback', '/auth/signout']);

function routeOf(path: string): string {
  const named = NAMED_API.find((api) => api.is.test(path));
  if (named) return named.route;
  if (/^\/api(\/[a-z][a-z0-9-]*)+$/.test(path) || /^\/rest\/v1\/[a-z_]+$/.test(path) || SIGN_IN_ROUTES.has(path)) return path;
  return path.startsWith('/_next/static/') ? '/_next/static' : pagePattern(path);
}

/** An address as its route: '/tickers/NVDA?from=x' is '/tickers/[symbol]'. Another site keeps only its name. */
export function cutAddress(address: string): string {
  try {
    const { origin, pathname } = new URL(address, 'https://lyra.invalid');
    const route = routeOf(pathname);
    return address.startsWith('/') ? route : `${origin}${route}`;
  } catch {
    return '/other';
  }
}

/** The marks that end a sentence or a bracket, not the address in it. */
const bare = (address: string) => address.replace(address.includes('[') ? /[),.;:!}]+$/ : /[)\],.;:!}]+$/, '');

/** Words with every address in them cut: 'GET /api/signals/NVDA' is 'GET /api/signals/[symbol]'. */
export const cutWords = (words: string) =>
  words
    .replace(/https?:\/\/[^\s"'`<>]+/gi, (address) => cutAddress(bare(address)))
    // One with no https:// in front, or only the page. 'and/or' and a file's 'src/lib' are not addresses.
    .replace(/(^|[^\w/.])((?:localhost|[\w-]+(?:\.[a-z][\w-]*)+)?(?::\d+)?)(\/[\w%[(][^\s"'`<>]*)/gi, (_all, before: string, site: string, page: string) => `${before}${site}${cutAddress(bare(page))}`);

const SAFE_WORDS = new Set([
  'sentry.op', 'sentry.origin', 'sentry.source', 'sentry.transaction', 'transaction', 'http.request.method', 'http.method', 'method', 'http.route', 'type', 'next.route', 'next.span_type',
]);

/** A timing's details: numbers, yes or no, and the few words that say what kind of work it was. */
const safeDetails = (data: Fields): Fields =>
  Object.fromEntries(Object.entries(data).flatMap(([key, value]): [string, unknown][] => {
    if (typeof value === 'number' || typeof value === 'boolean') return [[key, value]];
    return typeof value === 'string' && SAFE_WORDS.has(key) ? [[key, cutWords(value)]] : [];
  }));

/** One timing. Those of the screen ('ui.') are named after the element, its label included, so they keep only their kind. */
export function scrubSentrySpan<T extends object>(span: T): T {
  const timing = span as { op?: string; description?: string; data?: Fields };
  if (timing.description !== undefined) timing.description = timing.op?.startsWith('ui.') ? timing.op : cutWords(timing.description);
  if (timing.data) timing.data = safeDetails(timing.data);
  return span;
}

type Note = { category?: string; message?: string; data?: Fields };

/** The notes kept before an error. A request keeps its method, route and status, a page change its two pages, and nothing else stays. */
function safeNote(note: Note): Note[] {
  const { message, data = {}, ...rest } = note;
  const text = (key: string) => (typeof data[key] === 'string' ? cutAddress(data[key] as string) : undefined);
  if (['fetch', 'xhr', 'http'].includes(note.category ?? '')) return [{ ...rest, data: { method: data.method ?? data['http.method'], url: text('url'), status_code: data.status_code } }];
  if (note.category === 'navigation') return [{ ...rest, data: { from: text('from'), to: text('to') } }];
  return note.category?.startsWith('sentry.') ? [{ ...rest, message: message && cutWords(message) }] : [];
}

/** What an event may hold. Each part with words of its own is cut further below. */
const SAFE_PARTS = new Set([
  'event_id', 'type', 'timestamp', 'start_timestamp', 'platform', 'level', 'environment', 'release', 'dist', 'sdk', 'debug_meta', 'measurements', 'transaction_info',
  'sdkProcessingMetadata', 'message', 'transaction', 'request', 'breadcrumbs', 'contexts', 'tags', 'exception', 'spans',
]);
/** What describes the browser or the server. The two that describe a request, `trace` and `nextjs`, are cut below. */
const SAFE_CONTEXTS = new Set(['trace', 'nextjs', 'browser', 'os', 'device', 'app', 'runtime', 'culture', 'cloud_resource']);
const SAFE_TAGS = new Set(['turbopack', 'runtime', 'level', 'handled', 'mechanism']);

/** Drop every field that isn't on the list. */
function keep(from: object | undefined, names: Set<string>) {
  const fields = from as Fields | undefined;
  if (fields) for (const name of Object.keys(fields)) if (!names.has(name)) delete fields[name];
}

interface EventLike {
  message?: unknown;
  transaction?: string;
  tags?: object;
  request?: Fields & { headers?: Fields };
  breadcrumbs?: Note[];
  contexts?: Record<string, Fields | undefined>;
  exception?: { values?: { value?: string; mechanism?: { data?: unknown }; stacktrace?: { frames?: { filename?: string; abs_path?: string; vars?: unknown }[] } }[] };
  spans?: object[];
}

/** A script written into a page has that page's address for a file name. */
const cutFile = (name: string | undefined) => (name && /^https?:/.test(name) && !name.includes('/_next/') ? cutAddress(name) : name);

export function scrubSentryEvent<T extends object>(sent: T): T {
  const event = sent as EventLike;
  // `extra` goes here: a rejected promise puts the whole thing it was rejected with in it. So does `user`.
  keep(event, SAFE_PARTS);
  keep(event.contexts, SAFE_CONTEXTS);
  keep(event.tags, SAFE_TAGS);
  if (typeof event.message === 'string') event.message = cutWords(event.message);
  if (event.transaction) event.transaction = cutWords(event.transaction);
  if (event.request) {
    const { url, method, headers = {} } = event.request;
    event.request = {
      ...(typeof url === 'string' ? { url: cutAddress(url) } : {}),
      ...(typeof method === 'string' ? { method } : {}),
      headers: Object.fromEntries(Object.entries(headers).filter(([name]) => SAFE_HEADERS.has(name.toLowerCase()))),
    };
  }
  if (event.breadcrumbs) event.breadcrumbs = event.breadcrumbs.flatMap(safeNote);
  for (const error of event.exception?.values ?? []) {
    if (error.value) error.value = cutWords(error.value);
    delete error.mechanism?.data;
    for (const frame of error.stacktrace?.frames ?? []) {
      frame.filename = cutFile(frame.filename);
      frame.abs_path = cutFile(frame.abs_path);
      delete frame.vars;
    }
  }
  const { trace, nextjs } = event.contexts ?? {};
  if (trace) scrubSentrySpan(trace);
  if (nextjs) for (const key of ['request_path', 'router_path']) if (typeof nextjs[key] === 'string') nextjs[key] = cutAddress(nextjs[key] as string);
  event.spans?.forEach(scrubSentrySpan);
  return sent;
}

type Client = NonNullable<ReturnType<typeof getClient>>;

/**
 * Every report travels in an envelope whose header names the page or button, out of reach of the steps above. The name
 * is taken out where the header is made, which also keeps it off the browser's own requests to Lyra, and again as the
 * envelope leaves: on the server Sentry writes it back in between, and a header that came with a request is reused whole.
 */
export const plainEnvelopes = {
  name: 'PlainEnvelopes',
  setup(client: Client) {
    client.on('createDsc', (header) => {
      delete header.transaction;
    });
    client.on('beforeEnvelope', ([header]) => {
      delete (header as { trace?: { transaction?: string } }).trace?.transaction;
    });
  },
};
