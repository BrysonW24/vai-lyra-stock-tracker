import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { safeInternalPath } from '@/lib/auth/safe-redirect';
import { linkIdentity } from '@/lib/people/link';
import { hasMark, newPinOpenCookie, PIN_LINK_ASKED, pinLinkAskedCleared } from '@/lib/auth/pin-link';

/**
 * Exchanges the email-confirmation / OAuth code for a session, then redirects in.
 * Failures redirect to the login form WITH a reason - the old behavior swallowed the
 * exchange error and bounced an expired/re-used link to /welcome with no explanation,
 * the single most confusing dead end in the funnel.
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const next = safeInternalPath(searchParams.get('next'));

  // A link asked for from Forgot your PIN, in this browser. One that comes back broken goes to the new PIN page, which says so.
  const askedForPin = hasMark(request.headers.get('cookie'), PIN_LINK_ASKED);
  const linkDidNotWork = () => {
    const failed = NextResponse.redirect(`${origin}/auth/new-pin`);
    failed.cookies.set(pinLinkAskedCleared);
    return failed;
  };

  // An old or used link comes back with no code.
  if (!code) {
    if (askedForPin) return linkDidNotWork();
    // Opened somewhere the link was not asked for: sign in says it did not work, where there is a way to ask again.
    const expired = searchParams.get('error_code') === 'otp_expired';
    return NextResponse.redirect(`${origin}/auth/login?error=${expired ? 'confirm_failed' : 'missing_code'}`);
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.redirect(`${origin}${next}`); // demo mode - nothing to exchange
  }

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return askedForPin ? linkDidNotWork() : NextResponse.redirect(`${origin}/auth/login?error=confirm_failed`);
  }
  // The link itself says what kind it is: only a new PIN link opens the new PIN page, whatever else was asked for here.
  const forNewPin = (data as { redirectType?: string | null } | null)?.redirectType === 'recovery';

  // A confirmed sign-in address is proof it belongs to this account.
  const user = (await supabase.auth.getUser?.())?.data.user;
  if (user?.email && user.email_confirmed_at) await linkIdentity('email', user.email, user.id);

  if (forNewPin) {
    const onward = NextResponse.redirect(`${origin}/auth/new-pin`);
    onward.cookies.set(newPinOpenCookie);
    onward.cookies.set(pinLinkAskedCleared);
    return onward;
  }

  return NextResponse.redirect(`${origin}${next}`);
}
