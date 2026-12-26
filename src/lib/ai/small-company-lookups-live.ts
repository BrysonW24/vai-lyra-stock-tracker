/** The reads behind small-company-lookups.ts: stored rows and kept lists only. No SEC, market or model call, and nothing is written. */
import { bounded } from '@/lib/ai/company-research-live';
import { readAskIdeas } from '@/lib/ai/idea-live';
import { buildLookups, type LookupInput, type LookupPlan, type LookupReads, type Lookups } from '@/lib/ai/small-company-lookups';
import { smallCompanies } from '@/lib/ai/small-company-risk';
import { readNewContracts } from '@/lib/ingestion/new-contracts';
import { MAX_NAMES, readSourcedReasons, type SourcedReason } from '@/lib/ingestion/sourced-reasons';
import { getIntelligenceLive } from '@/lib/intelligence-live';
import { cardIdea } from '@/lib/loop/read-idea';
import { keptRecentFilings } from '@/lib/sec/filings-live';
import { keptCompanies } from '@/lib/sec/read';
import { readSignalHistory } from '@/lib/signal-history';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const HISTORY_MS = 1_200;

/** Each name's newest contract and purchase. The stored read takes 25 names at a time. Undefined where there is no database. */
async function readReasons(symbols: string[], now: Date): Promise<Record<string, SourcedReason[]> | undefined> {
  const db = await createSupabaseServerClient();
  if (!db) return undefined;
  const groups = Array.from({ length: Math.ceil(symbols.length / MAX_NAMES) }, (_, i) => symbols.slice(i * MAX_NAMES, (i + 1) * MAX_NAMES));
  const found = await Promise.all(groups.map((group) => readSourcedReasons(db, group, { now, perName: 1, eachKind: true })));
  return Object.assign({}, ...found);
}

/** Reads only what the question needs, each on its own clock: a slow store costs its own lines, never the answer. */
export async function readLookups(plan: LookupPlan, input: Omit<LookupInput, 'plan' | 'reads'>): Promise<Lookups> {
  const { now, goalSaved } = input;
  const has = (...topics: LookupPlan['topics']) => topics.some((topic) => plan.topics.includes(topic));
  const everySmall = has('standouts', 'contracts');
  const small = smallCompanies().map((company) => company.symbol);
  const symbols = [...new Set([...plan.named, ...(everySmall ? small : [])])];
  const [reasons, contracts, filings, news, accounts, history, idea] = await Promise.all([
    symbols.length ? bounded(() => readReasons(symbols, now)) : undefined,
    has('contracts') ? bounded(async () => {
      const db = await createSupabaseServerClient();
      return db ? readNewContracts(db, now, 12) : undefined;
    }) : undefined,
    bounded(() => keptRecentFilings(now.getTime())),
    plan.named.length || has('standouts', 'news') ? bounded(getIntelligenceLive) : undefined,
    bounded(() => keptCompanies(plan.named.length ? plan.named : small)),
    has('record') ? bounded(() => readSignalHistory(['strong_setup', 'watchlist_setup'], HISTORY_MS)) : undefined,
    // A goal is saved only in an account, so the reader is signed in.
    has('goal') && goalSaved ? readAskIdeas(true, [], now).then(cardIdea) : undefined,
  ]);
  const reads: LookupReads = { reasons, contracts, filings, news, accounts, history, idea };
  return buildLookups({ ...input, plan, reads });
}
