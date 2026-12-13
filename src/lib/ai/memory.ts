/**
 * Memory the reader controls: short facts they asked Lyra to remember. Only the reader's own act
 * adds one - no model writes here. The client is the caller's, so row security applies, and every
 * query also names the reader's id.
 *
 * Until migration 083 is applied the table does not exist: reads say `ready: false` and nothing
 * throws.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { detectInjectionAttempt } from '@/lib/ai/guardrails/injection';

export const MAX_FACT_CHARS = 200;
export const MAX_FACTS = 40;

export type FactSource = 'chat' | 'settings';

export interface PersonFact {
  id: string;
  fact: string;
  source: FactSource;
  createdAt: string;
  expiresAt: string;
}

export type MemoryFailure = 'not_ready' | 'empty' | 'too_long' | 'not_a_fact' | 'full' | 'failed';
export type MemoryResult<T> = { ok: true; value: T } | { ok: false; reason: MemoryFailure };

const COLUMNS = 'id, fact, source, created_at, expires_at';

type Failure = { code?: string; message?: string };

const missingTable = (error: Failure) =>
  error.code === 'PGRST205' || error.code === '42P01' || /does not exist|schema cache/i.test(error.message ?? '');
const failure = (error: Failure) => ({ ok: false as const, reason: missingTable(error) ? ('not_ready' as const) : ('failed' as const) });

const toFact = (row: Record<string, unknown>): PersonFact => ({
  id: String(row.id),
  fact: String(row.fact),
  source: row.source === 'chat' ? 'chat' : 'settings',
  createdAt: String(row.created_at),
  expiresAt: String(row.expires_at),
});

/** The reader's unexpired facts, newest first. */
export async function listFacts(client: SupabaseClient, userId: string, nowMs = Date.now()): Promise<MemoryResult<PersonFact[]>> {
  const { data, error } = await client
    .from('person_facts')
    .select(COLUMNS)
    .eq('user_id', userId)
    .gt('expires_at', new Date(nowMs).toISOString())
    .order('created_at', { ascending: false })
    .limit(MAX_FACTS);
  if (error) return failure(error);
  return { ok: true, value: (data ?? []).map(toFact) };
}

/** Saying the same thing twice keeps one copy. */
export async function rememberFact(client: SupabaseClient, userId: string, raw: unknown, source: FactSource = 'settings'): Promise<MemoryResult<PersonFact>> {
  const fact = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
  if (!fact) return { ok: false, reason: 'empty' };
  if (fact.length > MAX_FACT_CHARS) return { ok: false, reason: 'too_long' };
  if (detectInjectionAttempt(fact)) return { ok: false, reason: 'not_a_fact' };

  const held = await listFacts(client, userId);
  if (!held.ok) return held;
  const same = held.value.find((entry) => entry.fact.toLowerCase() === fact.toLowerCase());
  if (same) return { ok: true, value: same };
  if (held.value.length >= MAX_FACTS) return { ok: false, reason: 'full' };

  const { data, error } = await client.from('person_facts').insert({ user_id: userId, fact, source }).select(COLUMNS).single();
  // Migration 109 holds the same cap in the database: two tabs saving the 40th at once meet it there.
  if (error) return /person_facts_full/.test(error.message ?? '') ? { ok: false, reason: 'full' } : failure(error);
  return { ok: true, value: toFact(data as Record<string, unknown>) };
}

export async function forgetFact(client: SupabaseClient, userId: string, id: string): Promise<MemoryResult<true>> {
  const { error } = await client.from('person_facts').delete().eq('user_id', userId).eq('id', id);
  if (error) return failure(error);
  return { ok: true, value: true };
}

/**
 * Forgets every fact and every saved chat turn. The turns go even where the facts table does not
 * exist yet: "forget everything" must not stop at the first thing it cannot find.
 */
export async function clearMemory(client: SupabaseClient, userId: string): Promise<MemoryResult<true>> {
  const [facts, turns] = await Promise.all(
    (['person_facts', 'chat_turns'] as const).map(async (table) => (await client.from(table).delete().eq('user_id', userId)).error),
  );
  const real = [facts, turns].find((error) => error && !missingTable(error));
  return real ? { ok: false, reason: 'failed' } : { ok: true, value: true };
}
