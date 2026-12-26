/**
 * Whether the price source is still talking about the company Lyra means. A ticker outlives its company: ANSS was
 * Ansys, and after the takeover the same four letters returned a fund. The rule is the hourly job's `renamed_to`
 * (workers/stock_scanner/ticker_health.py): the words and the cases both are held to are in
 * contracts/same-company.json, so change them there. SERVER ONLY.
 */
import contract from '../../../contracts/same-company.json';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

/** Words that say nothing about which company it is. */
const GENERIC = new Set(contract.generic_words);

const wordsOf = (name: string) => name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const tellingWords = (words: string[]) => words.filter((word) => word.length > 1 && !GENERIC.has(word));

/** True unless the two names share nothing distinctive: "Alphabet Class A" and "Alphabet Inc." agree. */
function namesAgree(ours: string, theirs: string): boolean {
  const [ourWords, theirWords] = [wordsOf(ours), wordsOf(theirs)];
  const [ourTelling, theirTelling] = [tellingWords(ourWords), tellingWords(theirWords)];
  if (!ourTelling.length || !theirTelling.length) return true;
  const [ourJoined, theirJoined] = [ourWords.join(''), theirWords.join('')];
  const initials = theirWords.map((word) => word[0]).join('');
  return (
    ourTelling.some((word) => theirJoined.includes(word)) ||
    theirTelling.some((word) => word.length > 3 && ourJoined.includes(word)) ||
    (ourJoined.length > 2 && initials.startsWith(ourJoined))
  );
}

/** Whether the source's name for these letters is another security's. Needs both names: with one there is nothing to compare. */
export function isAnotherCompany(symbol: string, ours: string, theirs: string): boolean {
  const known = Boolean(ours) && ours.toUpperCase() !== symbol.toUpperCase();
  return known && Boolean(theirs) && !namesAgree(ours, theirs);
}

const KEEP_MS = 3_600_000;
const RETRY_MS = 60_000;
const READ_TIMEOUT_MS = 3_000;

type Names = ReadonlyMap<string, string>;

/** The names the hourly job checks against. Null with no database, or when it did not answer in time. */
async function readSavedNames(): Promise<Names | null> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return null;
    const { data, error } = await admin.from('stock_tickers').select('symbol, company_name').limit(1000).abortSignal(AbortSignal.timeout(READ_TIMEOUT_MS));
    if (error || !data) return null;
    return new Map(data.flatMap((row) => (row.company_name ? [[String(row.symbol).toUpperCase(), String(row.company_name)] as const] : [])));
  } catch {
    return null;
  }
}

let held: { until: number; names: Promise<Names | null> } | null = null;

/** One read an hour for each running copy of the app, shared by every name on a page. A failed read is tried again after a minute. */
function savedNames(): Promise<Names | null> {
  if (held && Date.now() < held.until) return held.names;
  const read = { until: Date.now() + KEEP_MS, names: readSavedNames() };
  held = read;
  void read.names.then((names) => {
    if (!names) read.until = Date.now() + RETRY_MS;
  });
  return read.names;
}

/** What Lyra calls this ticker: the saved name, else the one in the app's own list, else "". */
async function ourNameFor(symbol: string): Promise<string> {
  const upper = symbol.toUpperCase();
  const saved = (await savedNames())?.get(upper);
  if (saved) return saved;
  // Loaded only here: a page in the browser takes a date helper from live-signals.ts and must not carry the list.
  const { demoDashboardData } = await import('@/lib/demo-data');
  return demoDashboardData.tickers.find((ticker) => ticker.symbol === upper)?.companyName ?? '';
}

/** What the price source sends about a ticker, beside its prices. */
interface ListingNames {
  longName?: string | null;
  shortName?: string | null;
}

/** An index (^GSPC), a currency (AUDUSD=X) or a future (GC=F). No company stands behind it, so no name is looked up. */
const NO_COMPANY = /[\^=]/;

/**
 * Whether an answer from the price source is for another company than the one Lyra lists under this ticker. A ticker
 * Lyra holds no name for is never refused: there is nothing to compare, so its price stands as it always did.
 */
export async function answersForAnotherCompany(symbol: string, listing: ListingNames | undefined): Promise<boolean> {
  const theirs = listing?.longName || listing?.shortName || '';
  if (!theirs || NO_COMPANY.test(symbol)) return false;
  return isAnotherCompany(symbol, await ourNameFor(symbol), theirs);
}

/**
 * The same question with its third answer: 'unread' when there was nothing to compare, for a reader that must say so.
 * Pass undefined for a source that did not answer.
 */
export async function companyBehind(symbol: string, listing: ListingNames | undefined): Promise<'same' | 'another' | 'unread'> {
  const theirs = listing?.longName || listing?.shortName || '';
  const ours = theirs ? await ourNameFor(symbol) : '';
  if (!ours || ours.toUpperCase() === symbol.toUpperCase()) return 'unread';
  return isAnotherCompany(symbol, ours, theirs) ? 'another' : 'same';
}

/** The same question of a whole chart answer, for a reader that has not taken it apart yet. */
export function chartIsForAnotherCompany(symbol: string, body: unknown): Promise<boolean> {
  const answer = body as { chart?: { result?: Array<{ meta?: ListingNames }> | null } } | null;
  return answersForAnotherCompany(symbol, answer?.chart?.result?.[0]?.meta);
}
