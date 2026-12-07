import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { bookSection, messageSection, noticedSection, setupSection, type KnowsSection } from '@/lib/knows/sections';
import { normaliseProfile } from '@/lib/preferences/profile';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * What the signed-in reader's account holds that shapes what Lyra shows or sends (GET), and the
 * erasing of the parts they can clear in place (DELETE). Every read runs under their own session,
 * so row access holds them to their own rows. A read that fails marks its section unavailable.
 */
export const dynamic = 'force-dynamic';

type Row = Record<string, unknown>;
interface Result {
  data?: unknown;
  count?: number | null;
  error?: { code?: string } | null;
}

const missingTable = (code: string | undefined) => code === '42P01' || code === 'PGRST205';

async function session() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { supabase: null, userId: null };
  const { data } = await supabase.auth.getUser();
  return { supabase, userId: data.user?.id ?? null };
}

const text = (value: unknown) => (typeof value === 'string' ? value : null);
const num = (value: unknown) => (value === null || value === undefined || value === '' ? null : Number(value));
const list = (value: unknown) => (Array.isArray(value) ? value.map(String) : []);
const hhmm = (value: unknown, fallback: string) => (typeof value === 'string' ? value.slice(0, 5) : fallback);

export async function GET() {
  const { supabase, userId } = await session();
  if (!supabase) return NextResponse.json({ ok: false, demo: true });
  if (!userId) return NextResponse.json({ ok: false }, { status: 401 });

  const one = (table: string, key = 'user_id') => supabase.from(table).select('*').eq(key, userId).maybeSingle();
  const count = (table: string) => supabase.from(table).select('id', { count: 'exact', head: true }).eq('user_id', userId);

  const [profile, operator, settings, alerts, channels, preferences, holdings, watchlist, levels, trades, activity, chat] = (await Promise.all([
    one('profiles', 'id'),
    one('operator_profiles'),
    one('user_settings'),
    one('user_alert_preferences'),
    supabase.from('notification_channels').select('channel_type').eq('user_id', userId).eq('is_active', true),
    supabase.from('preference_profiles').select('profile').eq('user_id', userId).maybeSingle(),
    count('portfolio_positions').eq('is_active', true),
    count('watchlist_items').eq('is_active', true),
    count('watchlist_items').eq('is_active', true).not('target_price', 'is', null),
    count('user_trade_logs'),
    count('interaction_events'),
    count('chat_turns'),
  ])) as Result[];

  const failed = (...results: Result[]) => results.some((result) => result.error);
  // No table yet is not a failure: there is simply no profile.
  const preferencesFailed = Boolean(preferences.error && !missingTable(preferences.error.code));
  const stored = (preferences.data as { profile?: unknown } | null)?.profile;
  const preference = stored ? normaliseProfile(stored) : null;

  const o = (operator.data ?? {}) as Row;
  const p = (profile.data ?? {}) as Row;
  const a = (alerts.data ?? {}) as Row;
  const hasSchedule = Boolean(stored && (stored as Row).schedule);

  const sections: KnowsSection[] = [
    setupSection(
      failed(profile, operator)
        ? null
        : {
            displayName: text(p.display_name),
            baseCurrency: text(p.base_currency),
            tradedBefore: text(o.traded_before),
            experienceLevel: text(o.experience_level),
            investingStyle: text(o.investing_style),
            preferredTimeframe: text(o.preferred_timeframe),
            riskComfort: text(o.risk_comfort),
            primaryGoal: text(o.primary_goal),
            beginnerMotivation: text(o.beginner_motivation),
            beginnerKnowledge: text(o.beginner_knowledge),
            beginnerInvolvement: text(o.beginner_involvement),
            beginnerLearningStyle: text(o.beginner_learning_style),
            beginnerHorizon: text(o.beginner_horizon),
            cashAvailable: num(o.cash_available),
            monthlyContribution: num(o.monthly_contribution),
            maxPositionSizePct: num(o.max_position_size_pct),
            defaultTradeAmount: num(o.default_trade_amount),
            primaryOutcome: text(o.primary_outcome),
            goalTarget: num(o.goal_target_amount),
          },
      'account',
    ),
    bookSection(
      failed(holdings, watchlist, levels, trades)
        ? null
        : { holdings: holdings.count ?? 0, watchlist: watchlist.count ?? 0, levels: levels.count ?? 0, trades: trades.count ?? 0 },
      'account',
    ),
    messageSection(
      failed(alerts, channels) || preferencesFailed
        ? null
        : {
            quietHoursEnabled: a.quiet_hours_enabled !== false,
            quietStart: hhmm(a.quiet_start, '22:00'),
            quietEnd: hhmm(a.quiet_end, '07:00'),
            timezone: text(a.timezone),
            alertMode: text(a.alert_mode),
            channels: [...new Set(((channels.data ?? []) as Row[]).map((row) => String(row.channel_type)))],
            mutedSymbols: list(a.muted_symbols),
            mutedThemes: list(a.muted_themes),
            dailyDigest: a.digest_enabled !== false,
            weeklyDigest: a.weekly_digest_enabled !== false,
            schedule: hasSchedule ? preference!.schedule : null,
          },
      'account',
    ),
    noticedSection(
      failed(settings, activity, chat) || preferencesFailed
        ? null
        : {
            profile: preference,
            capture: {
              on: Boolean((settings.data as Row | null)?.twin_capture_enabled),
              activity: activity.count ?? 0,
              chat: chat.count ?? 0,
            },
          },
      'account',
    ),
  ];

  return NextResponse.json({ ok: true, sections });
}

const Item = z.object({ item: z.enum(['setup', 'noticed', 'capture']) });

const SETUP_COLUMNS = [
  'traded_before', 'experience_level', 'investing_style', 'preferred_timeframe', 'risk_comfort', 'primary_goal',
  'beginner_motivation', 'beginner_knowledge', 'beginner_involvement', 'beginner_learning_style', 'beginner_horizon',
  'cash_available', 'monthly_contribution', 'max_position_size_pct', 'default_trade_amount', 'primary_outcome', 'goal_target_amount',
] as const;

export async function DELETE(request: NextRequest) {
  const { supabase, userId } = await session();
  if (!supabase) return NextResponse.json({ ok: false, demo: true });
  if (!userId) return NextResponse.json({ ok: false }, { status: 401 });
  const body = Item.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ ok: false }, { status: 400 });

  if (body.data.item === 'setup') {
    const { error } = await supabase
      .from('operator_profiles')
      .update(Object.fromEntries(SETUP_COLUMNS.map((column) => [column, null])))
      .eq('user_id', userId);
    return error ? NextResponse.json({ ok: false }, { status: 500 }) : NextResponse.json({ ok: true });
  }

  if (body.data.item === 'capture') {
    const { error } = await supabase.from('user_settings').update({ twin_capture_enabled: false }).eq('user_id', userId);
    return error ? NextResponse.json({ ok: false }, { status: 500 }) : NextResponse.json({ ok: true });
  }

  // Opened-item events have no owner delete policy, so they go through the service key, fenced to
  // the id from the verified session and never one from the request.
  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ ok: false }, { status: 503 });
  const [events, chat, preferences] = (await Promise.all([
    admin.from('interaction_events').delete().eq('user_id', userId),
    supabase.from('chat_turns').delete().eq('user_id', userId),
    supabase.from('preference_profiles').select('profile').eq('user_id', userId).maybeSingle(),
  ])) as Result[];
  if (events.error || chat.error || (preferences.error && !missingTable(preferences.error.code))) {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
  const stored = (preferences.data as { profile?: unknown } | null)?.profile;
  if (stored) {
    const { error } = await supabase
      .from('preference_profiles')
      .update({ profile: { ...normaliseProfile(stored), noticed: [] }, updated_at: new Date().toISOString() })
      .eq('user_id', userId);
    if (error) return NextResponse.json({ ok: false }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
