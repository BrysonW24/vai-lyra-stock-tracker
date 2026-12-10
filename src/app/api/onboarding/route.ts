import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { validTimezone } from '@/lib/timezone';
import type { OperatorProfile, CapitalContext, AlertPreferences, StrategySelection } from '@/lib/onboarding';

/**
 * Onboarding persistence API. Saves operator profile, capital context, strategy, alert
 * preferences and onboarding progress for signed-in users. Uses the cookie-aware
 * (RLS-enforced) Supabase client, so each user can only write their own rows.
 */

interface OnboardingRequest {
  /** Every section is optional: a single setup question sends only its own, and only that is written. */
  profile?: OperatorProfile;
  completionPct?: number;
  capital?: CapitalContext;
  alerts?: AlertPreferences;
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
  return NextResponse.json({ ok: true, profile: Object.keys(profile).length ? profile : null });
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
    if (!profile && !capital && !strategy && !body.alerts) {
      return NextResponse.json({ ok: false, error: 'Nothing to save' }, { status: 400 });
    }

    // Upsert into operator_profiles. A section that was not sent is left out of the row entirely, so
    // the saved columns keep their values; an unanswered capital field is dropped the same way.
    const answered = (fields: Record<string, unknown>) =>
      Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));
    if (profile || capital || strategy) {
      const { error: profileError } = await supabase.from('operator_profiles').upsert(
        {
          user_id: user.id,
          // Only the questions that were answered. An unanswered one is left out, so a later setup
          // run cannot blank an answer that is already saved (board row 494).
          ...answered({
            experience_level: profile?.experienceLevel || undefined,
            investing_style: profile?.investingStyle || undefined,
            preferred_timeframe: profile?.preferredTimeframe || undefined,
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
          { ok: false, error: `Failed to save operator profile: ${profileError.message}` },
          { status: 400 },
        );
      }
    }

    // Base currency lives in profiles (the table the cross-currency trade guard reads). Capturing it
    // here means a new AU user's AUD trades work without first visiting Account settings. Best-effort:
    // the profiles row exists from the signup trigger, so this only updates the one column.
    if (body.capital?.baseCurrency) {
      const { error: currencyError } = await supabase
        .from('profiles')
        .update({ base_currency: body.capital.baseCurrency, updated_at: new Date().toISOString() })
        .eq('id', user.id);
      if (currencyError) console.warn('Failed to save base currency:', currencyError.message);
    }

    if (body.alerts) {
      const timezone = validTimezone(body.timezone);
      const { error: alertsError } = await supabase
        .from('user_alert_preferences')
        .upsert(
          {
            user_id: user.id,
            ...(timezone ? { timezone } : {}),
            strong_setup_enabled: body.alerts.strongSetupAlerts,
            portfolio_risk_enabled: body.alerts.portfolioRiskAlerts,
            watchlist_trigger_enabled: body.alerts.watchlistTriggerAlerts,
            invalidation_enabled: body.alerts.signalInvalidationAlerts,
            // Left out when not sent: a second run on a browser that has not granted Push shows the
            // switch off by itself, and that must not be written over a saved "on".
            ...(typeof body.alerts.pushEnabled === 'boolean' ? { push_enabled: body.alerts.pushEnabled } : {}),
            min_signal_score: body.alerts.minSignalScore ?? 75,
            paper_bot_alerts: body.alerts.paperBotAlerts,
            order_approval_alerts: body.alerts.orderApprovalAlerts,
            macro_alerts: body.alerts.macroAlerts,
            theme_alerts: body.alerts.themeAlerts,
            watchlist_movement_alerts: body.alerts.watchlistMovementAlerts,
            portfolio_movement_alerts: body.alerts.portfolioMovementAlerts,
            digest_enabled: Boolean(body.alerts.dailyDigest || body.alerts.hourlyDigest),
            frequency: body.alerts.hourlyDigest ? 'hourly' : 'daily',
            hourly_digest_enabled: body.alerts.hourlyDigest,
            weekly_digest_enabled: true,
            digest_time: body.alerts.digestTime || '08:00',
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id' },
        );
      if (alertsError) {
        return NextResponse.json(
          { ok: false, error: `Failed to save alert preferences: ${alertsError.message}` },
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

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Unknown error' },
      { status: 500 },
    );
  }
}
