import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cacheGet, cacheSet } from '@/lib/cache';
import { gitHubSink } from '@/lib/feedback';
import { isMissingTable } from '@/lib/subscribe-store';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { RAISED_LIMIT, asRaised, type RaisedIssue, type StateRead } from './raised';

/** The server side of "Your feedback": which issues an account raised, and where each stands on GitHub. */

const READ_TIMEOUT_MS = 5_000;
/** A closed issue shows as closed within a minute, and a page opened twice asks GitHub once. */
const STATE_TTL_SECONDS = 60;

export interface Reader {
  supabase: SupabaseClient;
  userId: string;
}

/** The signed-in reader. Null for a guest, on Solo, and when the session could not be read. */
export async function signedInReader(): Promise<Reader | null> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data } = supabase ? await supabase.auth.getUser() : { data: null };
    return supabase && data?.user ? { supabase, userId: data.user.id } : null;
  } catch {
    return null;
  }
}

/**
 * The tickers a signed-in reader holds or watches now, for the feedback box to take out of a public post
 * before it is shown. Null when either list could not be read, so the box can say it could not check.
 */
export async function ownTickers({ supabase, userId }: Reader): Promise<string[] | null> {
  try {
    const [held, watched] = await Promise.all(
      (['portfolio_positions', 'watchlist_items'] as const).map((table) => supabase.from(table).select('symbol').eq('user_id', userId).eq('is_active', true)),
    );
    if (held.error || watched.error) return null;
    const symbols = [...(held.data ?? []), ...(watched.data ?? [])].map((row) => String((row as { symbol?: unknown }).symbol ?? '').trim());
    return [...new Set(symbols.filter(Boolean))];
  } catch {
    return null;
  }
}

/** Keep a posted issue on the account. False when it was not, so the reader's device keeps it instead. */
export async function keepOnAccount({ supabase, userId }: Reader, issue: RaisedIssue): Promise<boolean> {
  try {
    const { error } = await supabase
      .from('feedback_issues')
      .insert([{ user_id: userId, issue_number: issue.number, url: issue.url, kind: issue.kind, title: issue.title, created_at: issue.at }]);
    if (error && !isMissingTable(error)) console.warn('[feedback] issue not kept on the account:', error.message);
    return !error;
  } catch {
    return false;
  }
}

/** The account's own issues, newest first. None until migration 123 is applied. Throws when a read fails. */
export async function accountRaised({ supabase, userId }: Reader): Promise<RaisedIssue[]> {
  const { data, error } = await supabase
    .from('feedback_issues')
    .select('issue_number, url, kind, title, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(RAISED_LIMIT);
  if (error) {
    if (isMissingTable(error)) return [];
    throw new Error(`feedback_issues: ${error.message}`);
  }
  const rows = (data ?? []) as Array<Record<'issue_number' | 'url' | 'kind' | 'title' | 'created_at', unknown>>;
  return rows
    .map((row) => asRaised({ number: row.issue_number, url: row.url, kind: row.kind, title: row.title, at: row.created_at }))
    .filter((issue): issue is RaisedIssue => issue !== null);
}

/**
 * Take one issue off the account's own list. GitHub is not touched. False when it is still on the list: a
 * delete that row security refuses comes back with no error, so the list is looked at afterwards.
 */
export async function takeOffAccount({ supabase, userId }: Reader, url: string): Promise<boolean> {
  try {
    const { error } = await supabase.from('feedback_issues').delete().eq('user_id', userId).eq('url', url);
    if (error && isMissingTable(error)) return true;
    const left = error ? null : await supabase.from('feedback_issues').select('url').eq('user_id', userId).eq('url', url).limit(1);
    if (left && !left.error && left.data?.length === 0) return true;
    console.warn('[feedback] issue not taken off the account:', (error ?? left?.error)?.message ?? 'the row is still there');
    return false;
  } catch {
    return false;
  }
}

type GitHubIssue = { state?: unknown; stateReason?: unknown; createdAt?: unknown } | null | undefined;

function asState(issue: GitHubIssue): StateRead {
  if (!issue) return { state: 'missing', at: null };
  const state = issue.state === 'OPEN' ? 'open' : issue.stateReason === 'NOT_PLANNED' ? 'not_planned' : 'closed';
  return { state, at: String(issue.createdAt) };
}

/** Where each number stands, in one GitHub request. Null when there was nothing to read or GitHub could not be read. */
export async function readStates(numbers: readonly number[]): Promise<{ states: Record<number, StateRead>; readAt: string } | null> {
  const sink = gitHubSink();
  if (!sink || numbers.length === 0) return null;
  const sorted = [...numbers].sort((a, b) => a - b);
  const key = `feedback:states:${sink.repo}:${sorted.join(',')}`;
  const kept = await cacheGet<{ states: Record<number, StateRead>; readAt: string }>(key);
  if (kept) return kept;

  const [owner, name] = sink.repo.split('/');
  const asked = sorted.map((n) => `i${n}:issue(number:${n}){state stateReason createdAt}`).join(' ');
  try {
    const res = await fetch('https://api.github.com/graphql', {
      method: 'POST',
      headers: { Authorization: `Bearer ${sink.token}`, 'Content-Type': 'application/json', 'User-Agent': 'lyra-feedback' },
      body: JSON.stringify({ query: `query($owner:String!,$name:String!){repository(owner:$owner,name:$name){${asked}}}`, variables: { owner, name } }),
      cache: 'no-store',
      signal: AbortSignal.timeout(READ_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`GitHub ${res.status}`);
    // A number that is not there comes back as null beside a NOT_FOUND error, with the others answered.
    const body = (await res.json()) as { data?: { repository?: Record<string, GitHubIssue> | null }; errors?: Array<{ type?: string; message?: string }> };
    const repository = body.data?.repository;
    const refused = (body.errors ?? []).find((error) => error.type !== 'NOT_FOUND');
    if (!repository || refused) throw new Error(refused?.message ?? 'GitHub did not answer for the repository');
    const read = { states: Object.fromEntries(sorted.map((n) => [n, asState(repository[`i${n}`])])), readAt: new Date().toISOString() };
    await cacheSet(key, read, STATE_TTL_SECONDS);
    return read;
  } catch (error) {
    console.warn('[feedback] could not read issue states:', error);
    return null;
  }
}
