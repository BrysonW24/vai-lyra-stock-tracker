import 'server-only';
import { cookies } from 'next/headers';
import { lastTelegramFailure, readSentMessages, type MessageReader } from '@/lib/messaging/centre';
import type { NextInput } from '@/lib/next-rows';
import { markOf, marksIn, NEXT_AWAY_COOKIE } from '@/lib/next-away';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { readPretendTrades } from '@/lib/trading/pretend-trades';
import { testResults, type TestResult } from '@/lib/trading/test-results';

export interface NextReader {
  /** Whose rows these are, for what they put away: a mark of the account, or of this device. */
  reader: string;
  away: string[];
  /** Each null when it could not be read. */
  setupDone: boolean | null;
  failedMessage: NonNullable<NextInput['account']>['failedMessage'];
  limits: AccountLimits | null;
  /** Pretend trade results that came in this week. Left out when nobody is signed in. */
  testResults?: TestResult[] | null;
}

/** What an account saved as its own limits. Each is null when nothing was saved. */
export interface AccountLimits {
  maxPositionPct: number | null;
  riskComfort: string | null;
}

/** The account's limits, or null when they could not be read, which is never the same as none saved. */
async function readLimits(supabase: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>, userId: string): Promise<AccountLimits | null> {
  const { data, error } = await supabase.from('operator_profiles').select('max_position_size_pct, risk_comfort').eq('user_id', userId).maybeSingle();
  if (error) return null;
  return { maxPositionPct: (data?.max_position_size_pct as number | null) ?? null, riskComfort: (data?.risk_comfort as string | null) ?? null };
}

/** The signed-in account's limits for a page that needs only them. Null when they could not be read, or nobody is signed in. */
export async function getAccountLimits(): Promise<AccountLimits | null> {
  try {
    const supabase = await createSupabaseServerClient();
    const user = supabase ? (await supabase.auth.getUser()).data.user : null;
    return supabase && user ? await readLimits(supabase, user.id) : null;
  } catch {
    return null;
  }
}

/** What Next for you needs that nothing else on Home reads. A read that fails says nothing, and never "no". */
export async function getNextReader(): Promise<NextReader> {
  const known: NextReader = { reader: 'device', away: [], setupDone: null, failedMessage: null, limits: null };
  try {
    known.away = marksIn((await cookies()).get(NEXT_AWAY_COOKIE)?.value);
    const supabase = await createSupabaseServerClient();
    const user = supabase ? (await supabase.auth.getUser()).data.user : null;
    if (!supabase || !user) return known;
    known.reader = markOf('account', user.id);
    const now = new Date();
    const [setup, sent, limits, pretend] = await Promise.all([
      supabase.from('onboarding_progress').select('operator_profile_completed').eq('user_id', user.id).maybeSingle(),
      readSentMessages(supabase as MessageReader, user.id).catch(() => ({ status: 'unavailable' as const })),
      readLimits(supabase, user.id),
      readPretendTrades(supabase, user.id, now),
    ]);
    known.limits = limits;
    known.testResults = pretend.state === 'failed' ? null : pretend.state === 'none' ? [] : testResults(pretend.trades, now);
    if (!setup.error) known.setupDone = Boolean(setup.data?.operator_profile_completed);
    if (sent.status === 'ok') {
      const last = lastTelegramFailure(sent.messages);
      // One that was never confirmed may have arrived, so it is not called failed. Messages says which it is.
      known.failedMessage = last?.outcome === 'failed' ? { id: last.id, at: last.at } : 'none';
    }
    return known;
  } catch {
    return known;
  }
}
