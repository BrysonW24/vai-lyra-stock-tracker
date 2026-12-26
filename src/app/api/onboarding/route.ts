import { NextRequest, NextResponse } from 'next/server';
import { saveRefused } from '@/lib/api/save-refused';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { validTimezone } from '@/lib/timezone';
import { holdTimeOf } from '@/lib/hold-time';
import { DEFAULT_ALERTS, matchesOldDefaults } from '@/lib/onboarding';
import type { OperatorProfile, CapitalContext, AlertPreferences, StrategySelection } from '@/lib/onboarding';
import type { CapitalToSave } from '@/lib/onboarding-save';
import { STRONG_SCORE } from '@/lib/score-bands';
import { alertFactsFromRow, alertStatus, type AlertStatusRow, type AlertStatusWord } from '@/lib/alert-status';
import { DEFAULT_NOTIFICATION_PREFERENCES } from '@/lib/notifications/types';

/**
 * Onboarding persistence API. Saves operator profile, capital context, strategy, alert
 * preferences and onboarding progress for signed-in users. Uses the cookie-aware
 * (RLS-enforced) Supabase client, so each user can only write their own rows.
 */

interface OnboardingRequest {
  /** Every section is optional: a single setup question sends only its own, and only that is written. */
  profile?: OperatorProfile;
  completionPct?: number;
  /**
   * "Check your setup answers" answered "Not sure yet", which names no time frame: the saved one, pre-picked for this
   * person, is emptied in the same write as the answer. Only sent from that screen, and ignored beside any other answer
   * or once the saved row is no longer the pre-picked set: that screen may have been open since before a real choice.
   */
  timeframeNotSure?: boolean;
  capital?: CapitalToSave;
  alerts?: AlertPreferences;
  /** First run asks only about name alerts and strong setups, never the detailed switches. */
  firstAlerts?: boolean;
  strategy?: StrategySelection;
  /** The device's IANA zone - quiet hours are evaluated in it. */
  timezone?: string;
}

const demoResponse = () =>
  NextResponse.json(
    {
      ok: false,
      demo: true,
      error: 'Supabase not configured - running in demo mode. Add NEXT_PUBLIC_SUPABASE_URL + anon key to enable persistence.',
    },
    { status: 200 },
  );

const unauthenticated = () =>
  NextResponse.json({ ok: false, error: 'Sign in to save your onboarding progress.' }, { status: 401 });

/** The signed-in person's saved setup answers; unanswered columns are left out. */
export async function GET() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return demoResponse();

  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return unauthenticated();

  const { data, error } = await supabase
    .from('operator_profiles')
    .select(
      'experience_level, investing_style, preferred_timeframe, risk_comfort, primary_goal, traded_before, beginner_motivation, beginner_knowledge, beginner_involvement, beginner_learning_style, beginner_horizon',
    )
    .eq('user_id', userData.user.id)
    .maybeSingle();
  if (error) return NextResponse.json({ ok: false, error: 'Could not read your saved answers.' }, { status: 500 });

  const profile = Object.fromEntries(
    Object.entries(data ?? {})
      .filter(([, value]) => value !== null && value !== '')
      .map(([column, value]) => [column.replace(/_(\w)/g, (_, letter: string) => letter.toUpperCase()), value]),
  );
  // The money and alert answers too, so each of those questions re-opens on what was saved and an
  // untouched Continue cannot write blank defaults over it (the readers are at the foot of this file).
  // The currency is handed back on its own as well: it can be saved (Account settings, or the column's
  // own value) while every money figure is still unanswered, and the Money question must open on it.
  const baseCurrency = await readSavedCurrency(supabase, userData.user.id);
  const capital = await readSavedCapital(supabase, userData.user.id, baseCurrency);
  const alerts = await readSavedAlerts(supabase, userData.user.id);
  // The strategy chosen, read on its own so a missing column can never cost the rest of the answers.
  const { data: strat, error: stratError } = await supabase.from('operator_profiles').select('strategy_id, strategy_overrides').eq('user_id', userData.user.id).maybeSingle();
  const strategy = !stratError && strat?.strategy_id ? { strategyId: String(strat.strategy_id), overrides: (strat.strategy_overrides ?? {}) as Record<string, unknown> } : undefined;
  const saved = {
    ...(strategy ? { strategy } : {}),
    // Said, so the strategy question does not open as if none was ever chosen.
    ...(stratError ? { strategyUnread: true } : {}),
    ...(capital !== undefined ? { capital } : {}),
    ...(alerts !== undefined ? { alerts } : {}),
    ...(baseCurrency !== undefined ? { baseCurrency } : {}),
  };
  return NextResponse.json({ ok: true, profile: Object.keys(profile).length ? profile : null, ...saved });
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return demoResponse();

    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (!user) return unauthenticated();

    const body = (await request.json()) as OnboardingRequest;

    const { profile, capital, strategy } = body;
    if (body.firstAlerts === true && (!body.alerts ||
      [body.alerts.strongSetupAlerts, body.alerts.watchlistTriggerAlerts, body.alerts.portfolioRiskAlerts].some(value => typeof value !== 'boolean'))) {
      return NextResponse.json({ ok: false, error: 'Choose the alerts you want.' }, { status: 400 });
    }
    if (!profile && !capital && !strategy && !body.alerts) {
      return NextResponse.json({ ok: false, error: 'Nothing to save' }, { status: 400 });
    }

    // Upsert into operator_profiles. A section that was not sent is left out of the row entirely, so
    // the saved columns keep their values; an unanswered capital field is dropped the same way.
    const answered = (fields: Record<string, unknown>) =>
      Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));
    if (profile || capital || strategy) {
      let emptyTimeframe = false;
      if (body.timeframeNotSure === true && !profile?.preferredTimeframe && holdTimeOf(profile) === 'unsure') {
        const now = await supabase
          .from('operator_profiles')
          .select('experience_level, investing_style, primary_goal, preferred_timeframe, risk_comfort, defaults_asked_at')
          .eq('user_id', user.id)
          .maybeSingle();
        if (now.error) return NextResponse.json({ ok: false, error: 'Your saved answers could not be read, so nothing was changed.' }, { status: 500 });
        emptyTimeframe = Boolean(now.data) && !now.data?.defaults_asked_at && matchesOldDefaults({
          experienceLevel: now.data?.experience_level,
          investingStyle: now.data?.investing_style,
          primaryGoal: now.data?.primary_goal,
          preferredTimeframe: now.data?.preferred_timeframe,
          riskComfort: now.data?.risk_comfort,
        });
      }
      const { error: profileError } = await supabase.from('operator_profiles').upsert(
        {
          user_id: user.id,
          // Only the questions that were answered. An unanswered one is left out, so a later setup
          // run cannot blank an answer that is already saved (board row 494).
          ...answered({
            experience_level: profile?.experienceLevel || undefined,
            investing_style: profile?.investingStyle || undefined,
            preferred_timeframe: profile?.preferredTimeframe || (emptyTimeframe ? null : undefined),
            risk_comfort: profile?.riskComfort || undefined,
            primary_goal: profile?.primaryGoal || undefined,
            // Beginner-specific fields
            traded_before: profile?.tradedBefore || undefined,
            beginner_motivation: profile?.beginnerMotivation || undefined,
            beginner_knowledge: profile?.beginnerKnowledge || undefined,
            beginner_involvement: profile?.beginnerInvolvement || undefined,
            beginner_learning_style: profile?.beginnerLearningStyle || undefined,
            beginner_horizon: profile?.beginnerHorizon || undefined,
          }),
          ...answered({
            cash_available: capital?.cashAvailable,
            monthly_contribution: capital?.monthlyContribution,
            max_position_size_pct: capital?.maxPositionSizePct,
            default_trade_amount: capital?.defaultTradeAmount,
            primary_outcome: capital?.primaryOutcome,
            simulation_enabled: capital?.simulationEnabled,
            strategy_id: strategy?.strategyId,
            strategy_overrides: strategy?.overrides,
          }),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' },
      );

      if (profileError) {
        return NextResponse.json(
          { ok: false, error: saveRefused(profileError, 'onboarding.profile', 'Lyra could not save your answers, try again.') },
          { status: 400 },
        );
      }
      // All five chosen today that happen to equal the old pre-selected set are a real choice: never
      // ask about them (row 299). Its own write, so a missing column cannot fail the save above.
      if (matchesOldDefaults(profile)) {
        await supabase.from('operator_profiles').update({ defaults_asked_at: new Date().toISOString() }).eq('user_id', user.id);
      }
    }

    // Base currency lives in profiles (the table the cross-currency trade guard reads). Capturing it
    // here means a new AU user's AUD trades work without first visiting Account settings. On failure the setup stays open for a retry:
    // the profiles row exists from the signup trigger, so this only updates the one column.
    if (body.capital?.baseCurrency) {
      // Saved in capitals, and only a real three-letter code: "gbp" is GBP, "pence" is refused.
      const baseCurrency = String(body.capital.baseCurrency).trim().toUpperCase();
      if (!/^[A-Z]{3}$/.test(baseCurrency)) return NextResponse.json({ ok: false, error: 'That is not a currency code, so use three letters like AUD.' }, { status: 400 });
      const { error: currencyError } = await supabase
        .from('profiles')
        .update({ base_currency: baseCurrency, updated_at: new Date().toISOString() })
        .eq('id', user.id);
      if (currencyError) return NextResponse.json({ ok: false, error: 'Could not save your currency.' }, { status: 400 });
    }

    // True when a save that sent alerts met a saved mute, quiet, custom or briefs-only choice and left the mode as it was.
    let keptAlertChoice = false;
    // The one word for the saved status (src/lib/alert-status.ts), so the finish says what Home and Notifications say.
    let keptStatus: AlertStatusWord | null = null;
    if (body.alerts) {
      const timezone = validTimezone(body.timezone);
      const namesOn = body.alerts.strongSetupAlerts || body.alerts.watchlistTriggerAlerts || body.alerts.portfolioRiskAlerts;
      // What is already saved decides what a default may be written over. Sign-up creates this row itself
      // (alert_mode 'balanced', frequency 'hourly'), so a row being there is NOT a choice: only a quiet, muted or
      // custom mode, a mute, or briefs-only is. A row that cannot be read is said, never guessed at.
      const savedRow = await supabase
        .from('user_alert_preferences')
        .select('alert_mode, mute_all, frequency, alerts_enabled, muted_until, quiet_hours_enabled, quiet_start, quiet_end')
        .eq('user_id', user.id)
        .maybeSingle();
      if (savedRow.error) {
        return NextResponse.json({ ok: false, error: 'Your saved alert choices could not be read, so nothing was changed.' }, { status: 500 });
      }
      const saved = (savedRow.data ?? {}) as { alert_mode?: string | null; mute_all?: boolean | null; frequency?: string | null };
      const choiceSaved = saved.mute_all === true || saved.alert_mode === 'quiet' || saved.alert_mode === 'muted' || saved.alert_mode === 'custom' || saved.frequency === 'briefings_only';
      // Untouched: no row, or the sign-up row (frequency null or 'hourly'). A saved 'daily' or other frequency is the reader's.
      const untouched = !choiceSaved && (!saved.frequency || saved.frequency === 'hourly');
      // Any save that sends alerts over a saved choice: the client then writes no mode of its own either.
      keptAlertChoice = choiceSaved;
      if (keptAlertChoice) keptStatus = alertStatus(alertFactsFromRow(savedRow.data as AlertStatusRow | null, DEFAULT_NOTIFICATION_PREFERENCES)).word;
      const a = body.alerts;
      const { error: alertsError } = await supabase
        .from('user_alert_preferences')
        .upsert(
          {
            user_id: user.id,
            ...(timezone ? { timezone } : {}),
            strong_setup_enabled: a.strongSetupAlerts,
            portfolio_risk_enabled: a.portfolioRiskAlerts,
            watchlist_trigger_enabled: a.watchlistTriggerAlerts,

            // Left out when not sent: a second run on a browser that has not granted Push shows the
            // switch off by itself, and that must not be written over a saved "on".
            ...(typeof a.pushEnabled === 'boolean' ? { push_enabled: a.pushEnabled } : {}),
            // One upsert records the mode and its switches. A network interruption must not leave
            // the dispatch router using an older mode while the screen says setup is finished.
            ...(body.firstAlerts === true ? (choiceSaved ? {} : {
              alert_mode: namesOn ? 'live' : 'muted',
              mute_all: !namesOn,
            }) : {
              invalidation_enabled: a.signalInvalidationAlerts,
              paper_bot_alerts: a.paperBotAlerts,
              order_approval_alerts: a.orderApprovalAlerts,
              macro_alerts: a.macroAlerts,
              theme_alerts: a.themeAlerts,
              watchlist_movement_alerts: a.watchlistMovementAlerts,
              portfolio_movement_alerts: a.portfolioMovementAlerts,
              // Only what was sent is written. A default fills a key only for an untouched account (no row, or the sign-up row), and
              // how often the reader hears from Lyra (frequency) and the weekly review are never this step's to change.
              ...(typeof a.minSignalScore === 'number' ? { min_signal_score: a.minSignalScore } : untouched ? { min_signal_score: STRONG_SCORE } : {}),
              ...(typeof a.dailyDigest === 'boolean' ? { digest_enabled: a.dailyDigest } : untouched ? { digest_enabled: false } : {}),
              ...(typeof a.digestTime === 'string' && a.digestTime ? { digest_time: a.digestTime } : untouched ? { digest_time: '08:00' } : {}),
              ...(untouched ? { frequency: 'daily', weekly_digest_enabled: true } : {}),
            }),
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id' },
        );
      if (alertsError) {
        return NextResponse.json(
          { ok: false, error: saveRefused(alertsError, 'onboarding.alerts', 'Lyra could not save your alert preferences, try again.') },
          { status: 400 },
        );
      }
    }

    // Upsert into onboarding_progress table to track completion.
    if (profile || body.completionPct !== undefined) {
      const { error: progressError } = await supabase
        .from('onboarding_progress')
        .upsert(
          {
            user_id: user.id,
            ...(profile ? { operator_profile_completed: true } : {}),
            ...(body.completionPct !== undefined ? { completion_pct: Math.min(Math.max(body.completionPct, 0), 100) } : {}),
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id' },
        );

      if (progressError) {
        // Log the error but don't fail the whole request - progress tracking is optional.
        console.warn('Failed to update onboarding progress:', progressError.message);
      }
    }

    return NextResponse.json(keptAlertChoice ? { ok: true, keptAlertChoice: true, alertStatus: keptStatus } : { ok: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Unknown error' },
      { status: 500 },
    );
  }
}

type ServerClient = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;

const toNumber = (value: unknown): number | undefined => {
  if (value === null || value === undefined || value === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};

/** The account's saved currency. `undefined`: the read failed ("not known"). `null`: the column is empty. */
async function readSavedCurrency(supabase: ServerClient, userId: string): Promise<string | null | undefined> {
  const currency = await supabase.from('profiles').select('base_currency').eq('id', userId).maybeSingle();
  if (currency.error) return undefined;
  const saved = (currency.data ?? {}) as unknown as Record<string, unknown>;
  return typeof saved.base_currency === 'string' && saved.base_currency ? saved.base_currency : null;
}

/**
 * The saved money answer. Read apart from the profile, so a column missing here cannot fail the
 * profile read. `undefined`: the read failed ("not known"). `null`: never answered.
 */
async function readSavedCapital(
  supabase: ServerClient,
  userId: string,
  baseCurrency: string | null | undefined,
): Promise<CapitalContext | null | undefined> {
  const money = await supabase
    .from('operator_profiles')
    .select('cash_available, monthly_contribution, max_position_size_pct, default_trade_amount, primary_outcome, simulation_enabled')
    .eq('user_id', userId)
    .maybeSingle();
  if (money.error) return undefined;
  const row = (money.data ?? {}) as unknown as Record<string, unknown>;
  const answer: CapitalContext = {
    cashAvailable: toNumber(row.cash_available),
    monthlyContribution: toNumber(row.monthly_contribution),
    maxPositionSizePct: toNumber(row.max_position_size_pct),
    defaultTradeAmount: toNumber(row.default_trade_amount),
    primaryOutcome: typeof row.primary_outcome === 'string' && row.primary_outcome ? row.primary_outcome : undefined,
    // The column defaults to false, so only `true` shows the reader chose it.
    simulationEnabled: row.simulation_enabled === true ? true : undefined,
  };
  if (Object.values(answer).every((value) => value === undefined)) return null;

  return { ...answer, simulationEnabled: row.simulation_enabled === true, baseCurrency: baseCurrency ?? undefined };
}

/** The saved alert choices, as the POST above writes them. `undefined`: the read failed. `null`: none saved. */
async function readSavedAlerts(supabase: ServerClient, userId: string): Promise<AlertPreferences | null | undefined> {
  const prefs = await supabase.from('user_alert_preferences').select('*').eq('user_id', userId).maybeSingle();
  if (prefs.error) return undefined;
  const row = prefs.data as unknown as Record<string, unknown> | null;
  if (!row) return null;
  const on = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback);
  return {
    ...DEFAULT_ALERTS,
    strongSetupAlerts: on(row.strong_setup_enabled, DEFAULT_ALERTS.strongSetupAlerts),
    portfolioRiskAlerts: on(row.portfolio_risk_enabled, DEFAULT_ALERTS.portfolioRiskAlerts),
    watchlistTriggerAlerts: on(row.watchlist_trigger_enabled, DEFAULT_ALERTS.watchlistTriggerAlerts),
    signalInvalidationAlerts: on(row.invalidation_enabled, DEFAULT_ALERTS.signalInvalidationAlerts),
    pushEnabled: on(row.push_enabled, false),
    watchlistMovementAlerts: on(row.watchlist_movement_alerts, DEFAULT_ALERTS.watchlistMovementAlerts),
    portfolioMovementAlerts: on(row.portfolio_movement_alerts, DEFAULT_ALERTS.portfolioMovementAlerts),
    paperBotAlerts: on(row.paper_bot_alerts, DEFAULT_ALERTS.paperBotAlerts),
    orderApprovalAlerts: on(row.order_approval_alerts, DEFAULT_ALERTS.orderApprovalAlerts),
    macroAlerts: on(row.macro_alerts, DEFAULT_ALERTS.macroAlerts),
    themeAlerts: on(row.theme_alerts, DEFAULT_ALERTS.themeAlerts),
    dailyDigest: on(row.digest_enabled, DEFAULT_ALERTS.dailyDigest),
    minSignalScore: toNumber(row.min_signal_score) ?? DEFAULT_ALERTS.minSignalScore,
    digestTime: typeof row.digest_time === 'string' && row.digest_time ? row.digest_time.slice(0, 5) : DEFAULT_ALERTS.digestTime,
  };
}
