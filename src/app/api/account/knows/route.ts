import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { circleStoreConfigured, upstashRedis } from '@/lib/circle/store';
import { KEPT_GROUPS, SHOWN_IN_SECTIONS, type KeptGroup } from '@/lib/knows/coverage';
import { captureOn, markCaptureChoice } from '@/lib/twin/consent';
import { bookSection, messageSection, noticedSection, recordsSection, setupSection, type KnowsSection, type LinkedCounts } from '@/lib/knows/sections';
import { chatProofAvailable } from '@/lib/notifications/chat-proof';
import { circleRecords, otherSubscriberIds, pairedChats, PERSON_TABLES, type Person } from '@/lib/person-data';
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
  if (!supabase) return { supabase: null, userId: null, email: null };
  const { data } = await supabase.auth.getUser();
  // Only a confirmed address finds an emailed sign-up, as in the download.
  const email = data.user?.email_confirmed_at ? (data.user.email ?? null) : null;
  return { supabase, userId: data.user?.id ?? null, email };
}

/** Counted by the download's own matching: a confirmed Telegram chat, a confirmed email or the account id. */
async function linkedRecords(person: Person): Promise<LinkedCounts> {
  const admin = createSupabaseAdminClient();
  const chats = admin ? await pairedChats(admin, person.userId).catch(() => null) : null;
  if (!admin || !chats) return { signups: null, circle: null };
  const circle = async () => {
    const records = circleStoreConfigured() ? await circleRecords(upstashRedis, chats) : [];
    return {
      members: records.filter((record) => record.member).length,
      messages: records.reduce((sum, record) => sum + record.turns.length, 0),
      requests: records.reduce((sum, record) => sum + record.requests.length, 0),
      notes: records.reduce((sum, record) => sum + record.feedback.length, 0),
      ratings: records.reduce((sum, record) => sum + record.ratings.length, 0),
    };
  };
  const [signups, held] = await Promise.all([
    otherSubscriberIds(admin, person, chats).then((ids) => ids.length).catch(() => null),
    circle().catch(() => null),
  ]);
  return { signups, circle: held };
}

/**
 * The channel names to list. Telegram only for a chat this account has confirmed; when that record
 * cannot be read, nothing is claimed either way.
 */
async function listedChannels(userId: string, rows: Row[]) {
  const telegram = rows.filter((row) => row.channel_type === 'telegram');
  const channels = [...new Set(rows.filter((row) => row.channel_type !== 'telegram').map((row) => String(row.channel_type)))];
  if (telegram.length === 0) return { channels, telegramUnconfirmed: false };
  const admin = createSupabaseAdminClient();
  const proven = admin && (await chatProofAvailable(admin)) ? await pairedChats(admin, userId).catch(() => null) : null;
  if (proven?.some((chat) => telegram.some((row) => String(row.destination) === chat))) channels.push('telegram');
  return { channels, telegramUnconfirmed: proven === null };
}

/**
 * Rows per kind for everything no other section speaks for, read from the export's own table list.
 * Some of these have no owner read policy, so they are counted with the service key, fenced to the id
 * from the verified session. Null when any count could not be read.
 */
async function otherRecords(userId: string) {
  const admin = createSupabaseAdminClient();
  if (!admin) return null;
  const rest = PERSON_TABLES.filter(({ table }) => !SHOWN_IN_SECTIONS.includes(table));
  const results = (await Promise.all(
    rest.map(({ table, column }) => admin.from(table).select(column, { count: 'exact' }).eq(column, userId).limit(1)),
  )) as Result[];
  if (results.some((result) => result.error && !missingTable(result.error.code))) return null;
  const counts = new Map(rest.map(({ table }, i) => [table, results[i].count ?? 0]));
  const grouped = new Set(KEPT_GROUPS.flatMap((group) => group.tables));
  const other: KeptGroup = { label: 'Other records', tables: rest.map(({ table }) => table).filter((table) => !grouped.has(table)) };
  return [...KEPT_GROUPS, other].map((group) => ({ group, count: group.tables.reduce((sum, table) => sum + (counts.get(table) ?? 0), 0) }));
}

const text = (value: unknown) => (typeof value === 'string' ? value : null);
const num = (value: unknown) => (value === null || value === undefined || value === '' ? null : Number(value));
const list = (value: unknown) => (Array.isArray(value) ? value.map(String) : []);
const hhmm = (value: unknown, fallback: string) => (typeof value === 'string' ? value.slice(0, 5) : fallback);

export async function GET() {
  const { supabase, userId, email } = await session();
  if (!supabase) return NextResponse.json({ ok: false, demo: true });
  if (!userId) return NextResponse.json({ ok: false }, { status: 401 });

  const one = (table: string, key = 'user_id') => supabase.from(table).select('*').eq(key, userId).maybeSingle();
  const count = (table: string) => supabase.from(table).select('id', { count: 'exact', head: true }).eq('user_id', userId);

  // Neither table has an `id`, and either may not be applied yet.
  const written = (table: string) => supabase.from(table).select('user_id', { count: 'exact' }).eq('user_id', userId).limit(1);

  const kept = otherRecords(userId);
  const linked = linkedRecords({ userId, email });
  const [profile, operator, settings, alerts, channels, preferences, holdings, watchlist, levels, trades, activity, chat, plans, reasons] = (await Promise.all([
    one('profiles', 'id'),
    one('operator_profiles'),
    one('user_settings'),
    one('user_alert_preferences'),
    supabase.from('notification_channels').select('channel_type, destination').eq('user_id', userId).eq('is_active', true),
    supabase.from('preference_profiles').select('profile').eq('user_id', userId).maybeSingle(),
    count('portfolio_positions').eq('is_active', true),
    count('watchlist_items').eq('is_active', true),
    count('watchlist_items').eq('is_active', true).not('target_price', 'is', null),
    count('user_trade_logs'),
    count('interaction_events'),
    count('chat_turns'),
    written('holding_plans'),
    written('trade_reasons'),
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

  const absent = (result: Result) => Boolean(result.error && missingTable(result.error.code));
  const writtenCount = (result: Result) => (absent(result) ? null : (result.count ?? 0));

  const listed = await listedChannels(userId, (channels.data ?? []) as Row[]);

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
      failed(holdings, watchlist, levels, trades) || [plans, reasons].some((result) => result.error && !absent(result))
        ? null
        : {
            holdings: holdings.count ?? 0,
            watchlist: watchlist.count ?? 0,
            levels: levels.count ?? 0,
            trades: trades.count ?? 0,
            plans: writtenCount(plans),
            reasons: writtenCount(reasons),
          },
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
            ...listed,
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
              on: captureOn(settings.data as Row | null),
              activity: activity.count ?? 0,
              chat: chat.count ?? 0,
            },
          },
      'account',
    ),
    recordsSection(await kept, await linked),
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
    // The goal as a plan (migration 132) is a setup answer too. It goes first, with its figure, in one
    // step; where the migration is not applied there is no plan to remove.
    const goal = await supabase.rpc('clear_account_goal');
    if (goal.error && goal.error.code !== 'PGRST202' && goal.error.code !== '42883') return NextResponse.json({ ok: false }, { status: 500 });
    const { error } = await supabase
      .from('operator_profiles')
      .update(Object.fromEntries(SETUP_COLUMNS.map((column) => [column, null])))
      .eq('user_id', userId);
    return error ? NextResponse.json({ ok: false }, { status: 500 }) : NextResponse.json({ ok: true });
  }

  if (body.data.item === 'capture') {
    // An upsert: with no settings row yet, an update would save nothing and keeping would stay on.
    if (!(await markCaptureChoice(supabase, false))) return NextResponse.json({ ok: false }, { status: 500 });
    const { error } = await supabase.from('user_settings').upsert({ user_id: userId, twin_capture_enabled: false }, { onConflict: 'user_id' });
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
