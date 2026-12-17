import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { matchesOldDefaults } from '@/lib/onboarding';

/**
 * Whether to ask this account its five setup questions once more (row 299). Anything that cannot be
 * read - signed out, no database, the column not yet added - answers "do not ask": asking is only
 * right when it can be remembered that it happened.
 */
export async function GET() {
  const supabase = await createSupabaseServerClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!supabase || !user) return NextResponse.json({ ask: false });

  const { data, error } = await supabase
    .from('operator_profiles')
    .select('experience_level, investing_style, primary_goal, preferred_timeframe, risk_comfort, traded_before, defaults_asked_at')
    .eq('user_id', user.id)
    .maybeSingle();
  if (error || !data || data.defaults_asked_at) return NextResponse.json({ ask: false });

  const ask = matchesOldDefaults({
    experienceLevel: data.experience_level,
    investingStyle: data.investing_style,
    primaryGoal: data.primary_goal,
    preferredTimeframe: data.preferred_timeframe,
    riskComfort: data.risk_comfort,
  });
  // "Have you traded before?" was never pre-selected, so a saved yes or no is kept.
  const tradedBefore = data.traded_before === 'yes' || data.traded_before === 'no' ? data.traded_before : undefined;
  return NextResponse.json({ ask, ...(ask && tradedBefore ? { tradedBefore } : {}) });
}

/** They answered or skipped: never ask again for this reason. No answer column is touched. */
export async function POST() {
  const supabase = await createSupabaseServerClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!supabase || !user) return NextResponse.json({ ok: false }, { status: 401 });

  const { error } = await supabase.from('operator_profiles').update({ defaults_asked_at: new Date().toISOString() }).eq('user_id', user.id);
  return error ? NextResponse.json({ ok: false }, { status: 500 }) : NextResponse.json({ ok: true });
}
