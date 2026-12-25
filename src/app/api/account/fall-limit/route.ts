import { NextRequest, NextResponse } from 'next/server';
import { FallLimitInput, limitFromRow, MAX_FALL_LIMIT_PCT, MIN_FALL_LIMIT_PCT } from '@/lib/fall-limit';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/**
 * How far the signed-in reader said their holdings could fall (account_fall_limits, migration 143). GET reads it,
 * PUT saves or changes it and DELETE removes it. Every call runs under the reader's own session, so row access holds
 * them to their own row. `unavailable` means there is nowhere to keep it yet, and never "no limit set".
 */
const unavailable = () => NextResponse.json({ ok: false, unavailable: true });
const signIn = () => NextResponse.json({ ok: false, error: 'Sign in to set your limit.' }, { status: 401 });
const failed = () => NextResponse.json({ ok: false }, { status: 500 });
/** Postgres and PostgREST's ways of saying the table is not there. */
const notApplied = (code: string | undefined) => code === '42P01' || code === 'PGRST205';

type Client = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;

async function open(): Promise<{ supabase: Client; userId: string } | NextResponse> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return unavailable();
  const { data, error } = await supabase.auth.getUser();
  if (data.user) return { supabase, userId: data.user.id };
  // A sign-in that could not be checked is a failure, never "signed out".
  return error?.name === 'AuthRetryableFetchError' ? failed() : signIn();
}

export async function GET() {
  try {
    const session = await open();
    if (session instanceof NextResponse) return session;
    const { data, error } = await session.supabase.from('account_fall_limits').select('limit_pct').eq('user_id', session.userId).maybeSingle();
    if (error) return notApplied(error.code) ? unavailable() : failed();
    if (!data) return NextResponse.json({ ok: true, limitPct: null });
    // A row that cannot be read is a failure, never "no limit set": the reader did set one.
    const limitPct = limitFromRow(data);
    return limitPct === null ? failed() : NextResponse.json({ ok: true, limitPct });
  } catch {
    return failed();
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await open();
    if (session instanceof NextResponse) return session;
    const sent = FallLimitInput.safeParse(await request.json().catch(() => null));
    if (!sent.success) {
      return NextResponse.json({ ok: false, error: `Enter a whole percent from ${MIN_FALL_LIMIT_PCT} to ${MAX_FALL_LIMIT_PCT}.` }, { status: 400 });
    }
    const { limitPct } = sent.data;
    const { error } = await session.supabase
      .from('account_fall_limits')
      .upsert({ user_id: session.userId, limit_pct: limitPct, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
    if (error) return notApplied(error.code) ? unavailable() : failed();
    return NextResponse.json({ ok: true, limitPct });
  } catch {
    return failed();
  }
}

export async function DELETE() {
  try {
    const session = await open();
    if (session instanceof NextResponse) return session;
    const { error } = await session.supabase.from('account_fall_limits').delete().eq('user_id', session.userId);
    if (error) return notApplied(error.code) ? unavailable() : failed();
    return NextResponse.json({ ok: true, limitPct: null });
  } catch {
    return failed();
  }
}
