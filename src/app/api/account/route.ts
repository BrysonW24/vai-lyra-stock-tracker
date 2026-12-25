import { NextRequest, NextResponse } from 'next/server';
import { saveRefused } from '@/lib/api/save-refused';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { erasePerson } from '@/lib/person-data';
import { validTimezone } from '@/lib/timezone';

/**
 * Account profile & settings API.
 *
 * - POST   updates the signed-in user's profile + settings (RLS-enforced client, own rows only).
 * - GET    returns everything Lyra holds about the user server-side, in one inspectable object
 *          (the "see what the twin knows about me" read-back the privacy doctrine requires).
 * - DELETE erases everything held about the account (lib/person-data: the rows the database would
 *          only blank, the subscriptions under the confirmed email, then the account, whose cascade takes the
 *          rest). It can only ever delete the authenticated caller's own account.
 *
 * Doctrine: opt-in, inspectable, deletable (docs/strategy/2026-07-16-digital-trading-twin.md).
 */

interface AccountRequest {
  displayName?: string;
  email?: string;
  baseCurrency?: string;
  timezone?: string;
  theme?: string;
  defaultTimeframe?: string;
  twinCaptureEnabled?: boolean;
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
  NextResponse.json({ ok: false, error: 'Sign in to manage your account.' }, { status: 401 });

export async function POST(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return demoResponse();

    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (!user) return unauthenticated();

    const body = (await request.json()) as AccountRequest;

    // Only what the request actually sends is written. A save that sends a name leaves the saved currency,
    // timezone, theme and timeframe exactly as they are: there are no defaults on a row that exists.
    const profileRow: Record<string, unknown> = { id: user.id, updated_at: new Date().toISOString() };
    if (typeof body.displayName === 'string') profileRow.display_name = body.displayName || null;
    if (typeof body.email === 'string') profileRow.email = body.email || null;
    const currency = typeof body.baseCurrency === 'string' ? body.baseCurrency.trim().toUpperCase() : '';
    if (/^[A-Z]{3}$/.test(currency)) profileRow.base_currency = currency;
    const zone = validTimezone(body.timezone);
    if (zone) profileRow.timezone = zone;

    const { error: profileError } = await supabase.from('profiles').upsert(profileRow, { onConflict: 'id' });

    if (profileError) {
      return NextResponse.json(
        { ok: false, error: saveRefused(profileError, 'account.profile', 'Lyra could not save your profile, try again.') },
        { status: 400 },
      );
    }

    // Upsert into user_settings table (theme, default_timeframe, twin capture opt-in).
    // twin_capture_enabled is only written when the caller explicitly sends it, so a plain
    // profile save never silently flips a privacy switch.
    const settingsRow: Record<string, unknown> = { user_id: user.id, updated_at: new Date().toISOString() };
    let settingsSent = false;
    if (typeof body.theme === 'string' && body.theme) { settingsRow.theme = body.theme; settingsSent = true; }
    if (typeof body.defaultTimeframe === 'string' && body.defaultTimeframe) { settingsRow.default_timeframe = body.defaultTimeframe; settingsSent = true; }
    if (typeof body.twinCaptureEnabled === 'boolean') {
      settingsRow.twin_capture_enabled = body.twinCaptureEnabled;
      settingsSent = true;
    }

    // Nothing about settings in the request: nothing is written, so no row is made with made-up values.
    const { error: settingsError } = settingsSent
      ? await supabase.from('user_settings').upsert(settingsRow, { onConflict: 'user_id' })
      : { error: null };

    if (settingsError) {
      return NextResponse.json(
        { ok: false, error: saveRefused(settingsError, 'account.settings', 'Lyra could not save your settings, try again.') },
        { status: 400 },
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Unknown error' },
      { status: 500 },
    );
  }
}

/**
 * Inspect read-back: return, under RLS, everything Lyra stores about the signed-in user across the
 * stated-preference tables. This is the "you can see what we hold" half of the privacy contract.
 */
export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return demoResponse();

    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (!user) return unauthenticated();

    const [profile, settings, operator] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
      supabase.from('user_settings').select('*').eq('user_id', user.id).maybeSingle(),
      supabase.from('operator_profiles').select('*').eq('user_id', user.id).maybeSingle(),
    ]);

    // A failed read is said, never answered as "nothing saved": setup asks for a currency where the account has none,
    // and would save the answer over the one that could not be read.
    if (profile.error || settings.error || operator.error) {
      return NextResponse.json({ ok: false, readFailed: true, error: 'Your account could not be read just now.' }, { status: 503 });
    }

    return NextResponse.json({
      ok: true,
      account: {
        userId: user.id,
        email: user.email ?? null,
        profile: profile.data ?? null,
        settings: settings.data ?? null,
        operatorProfile: operator.data ?? null,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Unknown error' },
      { status: 500 },
    );
  }
}

/**
 * Erase the authenticated user's server-side data through the one path in lib/person-data. The id
 * comes from the verified session, never from the request body.
 */
export async function DELETE() {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return demoResponse();

    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (!user) return unauthenticated();

    const admin = createSupabaseAdminClient();
    if (!admin) {
      return NextResponse.json(
        { ok: false, error: 'Server-side deletion is not available (service role not configured).' },
        { status: 503 },
      );
    }

    const { onYourDevice } = await erasePerson(admin, { userId: user.id, email: user.email_confirmed_at ? (user.email ?? null) : null });
    return NextResponse.json({ ok: true, deleted: true, onYourDevice });
  } catch (err) {
    console.error('account delete failed', err instanceof Error ? err.message : err);
    return NextResponse.json(
      { ok: false, error: 'Could not delete everything, so your account has been kept. Please try again.' },
      { status: 500 },
    );
  }
}
