/**
 * New US federal contracts of the last seven days, largest first, from USAspending.gov (free, no key).
 *
 * "New" is USAspending's own `new_awards_only`: the contract was first signed inside the window, so a
 * years-old contract that was amended this week is not listed. Kept in `gov_awards` as kind `new_contract`
 * (migration 122 adds `amount_usd`). The amount is the money committed so far, not a ceiling.
 *
 * Defense contracts (including the Army Corps of Engineers) are published about 90 days late, so a
 * seven-day list is the other departments only. Checked 21 Dec 2026: Defense totalled US$0.1M for
 * 14-21 Dec, against US$2.2B single awards dated July. `NEW_CONTRACTS_COVERAGE` says so to a reader.
 *
 * No model writes any of it: the one-line description is the record's own words, tidied.
 */
import { formatUsd, isSameRecipient, NAMESAKE_UEIS, type FetchImpl } from '@/lib/ingestion/usaspending';

const ENDPOINT = 'https://api.usaspending.gov/api/v2/search/spending_by_award/';
export const NEW_CONTRACT_KIND = 'new_contract';
/** One a small listed company won, too small for that list (workers/small_contracts). Also dated by the day it was signed. */
export const SMALL_CONTRACT_KIND = 'small_contract';
export const NEW_CONTRACTS_COVERAGE =
  'Defense contracts are published about 90 days late, so this list is mostly the other US federal departments.';
/** For the Telegram message, where room is short (65 characters at most). */
export const NEW_CONTRACTS_COVERAGE_SHORT = 'Defense contracts show about 90 days late, so few appear here.';

const DAY_MS = 86_400_000;
const day = (d: Date) => d.toISOString().slice(0, 10);

export interface Company {
  symbol: string;
  name: string;
}

export interface NewContract {
  id: string;
  agency: string;
  recipient: string;
  amountUsd: number;
  awardedOn: string;
  description: string;
  sourceUrl: string;
  /** Only where the recipient's name IS a company's name. A subsidiary under another name has none. */
  tickers: string[];
}

interface Row {
  'Recipient Name'?: string;
  'Recipient UEI'?: string;
  'Awarding Agency'?: string;
  'Award Amount'?: number;
  'Base Obligation Date'?: string;
  Description?: string;
  PSC?: { description?: string } | null;
  generated_internal_id?: string;
}

const KEEP_CAPITALS = new Set(['US', 'U.S', 'USA', 'IT', 'NASA', 'USCG', 'VA', 'FEMA', 'NOAA', 'FAA', 'DHS', 'IDIQ', 'BPA', 'HVAC', 'O&M']);
/** Descriptions that say nothing about what was bought. */
const EMPTY_WORDS = /^(see (the )?(statement of work|sow|attached)|express report\b)/i;
const MAX_DESCRIPTION = 140;

/** The record's own words: its product category when the text says nothing. Stored as written, tidied on read. */
function ownWords(description: string | undefined, category: string | undefined): string {
  const text = (description ?? '').replace(/\s+/g, ' ').trim();
  return text && !EMPTY_WORDS.test(text) ? text : (category ?? '').replace(/\s+/g, ' ').trim();
}

/** The record's description in plain words, whole: its product category when the text says nothing. */
export function plainWords(description: string | undefined, category: string | undefined): string {
  let text = ownWords(description, category);
  if (!text) return 'No description on the record';
  const letters = text.replace(/[^A-Za-z]/g, '');
  if (letters && letters.replace(/[^A-Z]/g, '').length / letters.length > 0.7) {
    // Sentence case, leaving codes (MH-60T), bracketed short forms (USCG) and known ones as written.
    text = text
      .split(' ')
      .map((word) => {
        const bare = word.replace(/^[^A-Za-z0-9&]+|[^A-Za-z0-9&]+$/g, '');
        return /\d/.test(bare) || KEEP_CAPITALS.has(bare) || /^\([A-Z]{2,6}\)/.test(word) ? word : word.toLowerCase();
      })
      .join(' ');
    text = text.charAt(0).toUpperCase() + text.slice(1);
  }
  return text;
}

/** The same as one short line, for a list or a message with no room for all of it. */
export function plainDescription(description: string | undefined, category: string | undefined): string {
  const text = plainWords(description, category);
  if (text.length <= MAX_DESCRIPTION) return text;
  return `${text.slice(0, MAX_DESCRIPTION - 3).replace(/\s+\S*$/, '')}...`;
}

function normalise(row: Row, companies: Company[]): NewContract | null {
  const id = row.generated_internal_id;
  const recipient = row['Recipient Name']?.trim();
  const agency = row['Awarding Agency']?.trim();
  const amountUsd = row['Award Amount'];
  const awardedOn = (row['Base Obligation Date'] ?? '').slice(0, 10);
  // Every listed figure needs its record, its date and a positive amount.
  if (!id || !recipient || !agency || !awardedOn || typeof amountUsd !== 'number' || !(amountUsd > 0)) return null;
  const namesake = NAMESAKE_UEIS.has(row['Recipient UEI'] ?? '');
  const tickers = namesake ? [] : [...new Set(companies.filter((c) => isSameRecipient(recipient, c.name)).map((c) => c.symbol))];
  return {
    id: `new-${id}`,
    agency,
    recipient,
    amountUsd,
    awardedOn,
    description: ownWords(row.Description, row.PSC?.description),
    sourceUrl: `https://www.usaspending.gov/award/${encodeURIComponent(id)}`,
    tickers,
  };
}

export type NewContractsRead = { ok: true; contracts: NewContract[] } | { ok: false };

/** The largest new contracts signed in the last seven days. `ok: false` means the source was not read. */
export async function fetchNewContracts(
  companies: Company[],
  { fetchImpl, now = new Date(), limit = 25 }: { fetchImpl?: FetchImpl; now?: Date; limit?: number } = {},
): Promise<NewContractsRead> {
  const send = fetchImpl ?? ((url, init) => fetch(url, init) as unknown as ReturnType<FetchImpl>);
  const body = {
    filters: {
      award_type_codes: ['A', 'B', 'C', 'D'],
      time_period: [{ start_date: day(new Date(now.getTime() - 7 * DAY_MS)), end_date: day(now), date_type: 'new_awards_only' }],
    },
    fields: ['Award ID', 'Recipient Name', 'Recipient UEI', 'Awarding Agency', 'Award Amount', 'Base Obligation Date', 'Description', 'PSC'],
    sort: 'Award Amount',
    order: 'desc',
    limit,
    page: 1,
  };
  try {
    const res = await send(ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return { ok: false };
    const data = (await res.json()) as { results?: Row[] };
    if (!Array.isArray(data.results)) return { ok: false };
    return { ok: true, contracts: data.results.map((r) => normalise(r, companies)).filter((c): c is NewContract => c !== null) };
  } catch {
    return { ok: false };
  }
}

/* eslint-disable @typescript-eslint/no-explicit-any -- the Supabase client's builder types are not exported usefully */
type Db = { from: (table: string) => any };

/** Keep what was read. Returns the rows kept, or null when the write was refused (migration 122 not applied). */
export async function storeNewContracts(db: Db, contracts: NewContract[], readAt: string): Promise<number | null> {
  if (contracts.length === 0) return 0;
  const rows = contracts.map((c) => ({
    id: c.id,
    region: 'US',
    kind: NEW_CONTRACT_KIND,
    agency: c.agency,
    recipient: c.recipient,
    tickers: c.tickers,
    theme: null,
    amount_text: formatUsd(c.amountUsd),
    amount_usd: c.amountUsd,
    award_date: c.awardedOn,
    summary: c.description,
    source_name: 'USAspending',
    source_url: c.sourceUrl,
    read_at: readAt,
  }));
  const { error } = await db.from('gov_awards').upsert(rows, { onConflict: 'id' });
  return error ? null : rows.length;
}

export type NewContractList =
  | { status: 'ok'; contracts: (NewContract & { amountText: string; readAt: string })[]; coverage: string; coverageShort: string }
  | { status: 'unavailable' };

/**
 * For the reads: the largest contracts signed in the last seven days. Nothing on file is `unavailable`: every week
 * has thousands of new contracts, so an empty window means they were not fetched, not that none were signed.
 */
export async function readNewContracts(db: Db, now: Date = new Date(), limit = 5): Promise<NewContractList> {
  try {
    const { data, error } = await db
      .from('gov_awards')
      .select('id, agency, recipient, amount_usd, amount_text, award_date, summary, source_url, tickers, read_at')
      .eq('kind', NEW_CONTRACT_KIND)
      .gte('award_date', day(new Date(now.getTime() - 7 * DAY_MS)))
      .order('amount_usd', { ascending: false })
      .limit(limit);
    if (error || !data?.length) return { status: 'unavailable' };
    return {
      status: 'ok',
      coverage: NEW_CONTRACTS_COVERAGE,
      coverageShort: NEW_CONTRACTS_COVERAGE_SHORT,
      contracts: (data as any[]).map((r) => ({
        id: r.id,
        agency: r.agency,
        recipient: r.recipient,
        amountUsd: Number(r.amount_usd),
        amountText: r.amount_text,
        awardedOn: r.award_date,
        description: plainDescription(r.summary, undefined),
        sourceUrl: r.source_url,
        tickers: r.tickers ?? [],
        readAt: r.read_at,
      })),
    };
  } catch {
    return { status: 'unavailable' };
  }
}
