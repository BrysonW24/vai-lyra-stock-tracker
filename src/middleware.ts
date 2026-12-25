import { type NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { rememberDestination, resumeDestination } from '@/lib/auth/return-to';
import { checkSignIn } from '@/lib/auth/sign-in-check';
import { SIGN_IN_UNCHECKED_PAGE } from '@/lib/auth/unchecked-page';
import { signInOnly, wasSignedOut } from '@/lib/auth/saved-sign-in';

/**
 * Refreshes the Supabase auth session on every request, and gates the app behind
 * sign-in when Supabase is configured: an unauthenticated visitor is redirected to
 * /auth/login. When Supabase isn't configured the app stays in open demo mode (no auth).
 *
 * Public paths (auth screens, the auth API callbacks) are always allowed through so a
 * signed-out user can actually reach the login/sign-up flow.
 */
/**
 * Paths reachable without signing in.
 *
 * /support and /terms were added 2026-07-20. Their absence here was the real defect: the
 * pages could have existed and still been unreachable, because middleware redirected every
 * non-public path to /welcome. Externally that looked like a 307 to a 186KB page that was
 * byte-identical to a nonsense path, so any status-code check reported "200, healthy".
 *
 * These three MUST stay public. App Store Connect requires a support URL and a privacy
 * policy URL, and a reviewer opens both without an account. A legal page behind a login is
 * the same as no legal page.
 */
// /whats-new is public on purpose: the changelog and the no-account community Ideas board
// live there - walling them behind sign-in would contradict "post and vote without an account".
// /transparency is public on purpose: it is Lyra's AI System Card - a governance/transparency
// readout of what the AI may/never do, its guardrails, and live eval results. A transparency page
// behind a login defeats its purpose (2026-07-27 audit V11 - the card was API-only with no surface).
// /subscribe is public on purpose: it is the no-account front door to the evening AI briefing (v0.134.0) -
// a friend given the link answers three questions and never signs in. The confirm/unsubscribe links
// land there too.
// /updates is public on purpose: it is where Lyra's free market read is published (v0.142.0), the same
// read for everyone, written with no account anywhere in the loop - a link to it must simply work.
// /feedback is public on purpose: feedback needs no account, and someone with none sees the list their own browser kept.
const PUBLIC_PREFIXES = ['/auth', '/api/auth', '/welcome', '/privacy', '/disclaimer', '/feedback', '/support', '/subscribe', '/terms', '/transparency', '/updates', '/whats-new'];
// Someone who changes their mind part way through setup can still delete their account, which is done on this page.
// It is not public: only a signed-in reader who has not finished setup is let through to it, and to no other page.
const DELETE_PAGE = '/account/data';
// Browser-install assets must never be caught by the first-run gate. A redirect here makes the
// manifest invalid and prevents service-worker registration for the exact fresh visitor who needs
// the install flow.
const PUBLIC_FILES = new Set(['/manifest.webmanifest', '/sw.js']);

function isPublicPath(pathname: string): boolean {
  return (
    pathname === '/telegram' ||
    PUBLIC_FILES.has(pathname) ||
    PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix)) ||
    pathname.startsWith('/api')
  );
}

/** True with a saved sign-in. A visitor on the read-only tour has none. */
const holdsSignIn = (request: NextRequest): boolean => signInOnly(request.cookies.getAll()).length > 0;

/** The sign-in could not be checked, so no page is served and no one is called signed out: this same address says so. */
function unchecked(kept: NextResponse): NextResponse {
  const page = new NextResponse(SIGN_IN_UNCHECKED_PAGE, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store' } });
  // A sign-in renewed on the way here must still reach the browser, or the next check has only the spent one.
  for (const cookie of kept.cookies.getAll()) page.cookies.set(cookie);
  return page;
}

/**
 * Sign out always wins. A renewal that was on its way when it was pressed can put the sign-in back afterwards, so one
 * this browser signed out of is dropped before any page or route sees it, whatever the service has heard. The code of a
 * new sign-in still under way stays, or its email link would not open.
 *
 * The browser's copy is cleared as a page opens, or when the page itself reads it (lib/supabase/client.ts). A request
 * made behind a page, or for a page fetched ahead, leaves it.
 */
export async function middleware(request: NextRequest) {
  const cookies = request.cookies.getAll();
  const ended = wasSignedOut(cookies, process.env.NEXT_PUBLIC_SUPABASE_URL ?? '') ? signInOnly(cookies) : [];
  for (const { name } of ended) request.cookies.delete(name);
  const response = await gate(request);
  const ahead = `${request.headers.get('sec-purpose')} ${request.headers.get('purpose')}`.includes('prefetch');
  const opensPage = !ahead && (request.headers.get('accept') ?? 'text/html').includes('text/html');
  if (opensPage) for (const { name } of ended) response.cookies.set(name, '', { path: '/', maxAge: 0 });
  return response;
}

async function gate(request: NextRequest) {
  let response = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    // Demo mode - no auth. A first-time visitor lands on the public marketing
    // page (/welcome) rather than being dropped straight into onboarding; its
    // "Set up my console" CTA carries them into /onboarding. Onboarding is still
    // mandatory before the app proper unlocks - completion is persisted in a
    // cookie the onboarding flow sets (demo has no Supabase metadata).
    const { pathname } = request.nextUrl;
    const isPublic = isPublicPath(pathname);
    const onboarded = request.cookies.get('lyra_onboarded')?.value === '1';
    // ?resume=1 is the home card's "Set up my console" (row 595): a device can carry the
    // onboarded cookie from one answered question while its setup is not done, and the button
    // must open the questions, not bounce home.
    const explicitReplay =
      request.nextUrl.searchParams.has('beat') ||
      request.nextUrl.searchParams.get('replay') === '1' ||
      request.nextUrl.searchParams.get('resume') === '1';
    if (
      onboarded &&
      pathname.startsWith('/onboarding') &&
      !explicitReplay
    ) {
      return NextResponse.redirect(new URL('/', request.url));
    }
    // "Look around first" (founder brief 2026-09-09: stop front-loading the whole setup).
    // A visitor who chose to explore gets the app immediately - Simple view's setup
    // checklist carries the deferred beats, each deep-linking back into onboarding. The
    // beats themselves are unchanged; only the moment we ask for them moved.
    const exploring = request.cookies.get('lyra_explore')?.value === '1';
    if (!onboarded && !exploring && !isPublic && !pathname.startsWith('/onboarding')) {
      return rememberDestination(request, NextResponse.redirect(new URL('/welcome', request.url)));
    }
    return isPublic || pathname.startsWith('/onboarding') ? response : resumeDestination(request, response);
  }

  const { pathname } = request.nextUrl;
  const isPublic = isPublicPath(pathname); // API routes enforce their own auth (401)

  // Resolve the session, but NEVER let a Supabase/edge hiccup crash the middleware. Before this
  // guard, `getUser()` throwing (auth service blip, edge fetch failure, malformed env at the edge)
  // returned MIDDLEWARE_INVOCATION_FAILED - a 500 on EVERY route, a total site outage from one
  // failed network call. A gate is not allowed to take down the whole app. On any failure we
  // FAIL SAFE: API/public paths pass through (they enforce their own auth), and an app page is
  // not served. Only a clear "nobody is signed in" goes to the public landing; a check with no
  // answer says so at the same address (503), so a signed-in person is never taken for a visitor.
  let renewed = false;
  let renewedElsewhere = false;
  const heldSignIn = holdsSignIn(request);
  const signIn = await checkSignIn<{ user_metadata?: Record<string, unknown> }>(async () => {
    const supabase = createServerClient(url, key, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          renewed = cookiesToSet.some(({ value }) => value !== '');
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    });
    const answer = await supabase.auth.getUser();
    renewedElsewhere = answer.error?.code === 'refresh_token_already_used';
    return answer;
  });
  if (signIn.state === 'unknown') {
    // The sign-in library empties the saved sign-in when a renewal is refused, even for too many requests. With no
    // clear answer that must not reach the browser, or the page behind: only a renewed sign-in is passed on.
    const kept = renewed ? response : NextResponse.next();
    // A visitor on the read-only tour has no sign-in to check, so the tour stays open.
    if (isPublic || (request.cookies.get('lyra_demo')?.value === '1' && !heldSignIn)) return kept;
    return unchecked(kept);
  }
  // Another request has already renewed this sign-in, and the browser may hold the newer one by now. This answer is
  // about the older one, so it must not empty what is saved.
  if (renewedElsewhere && !renewed) response = NextResponse.next();
  const user = signIn.state === 'in' ? signIn.user : null;

  if (!user && !isPublic) {
    // Read-only demo tour (set by /api/demo): doctrine says a visitor sees the product
    // BEFORE signing up. Reads work via the anon key's read-only RLS; every write API
    // still requires a session, so the tour cannot touch data.
    if (request.cookies.get('lyra_demo')?.value === '1') {
      return pathname.startsWith('/onboarding') ? response : resumeDestination(request, response);
    }
    // Send signed-out visitors to the public marketing landing (which links to sign in /
    // sign up) rather than straight to the login form.
    const landingUrl = new URL('/welcome', request.url);
    return rememberDestination(request, NextResponse.redirect(landingUrl));
  }

  // A now-authenticated user must shed the read-only demo-tour cookie. /api/demo sets it for 7
  // days and nothing else ever clears it, so without this a freshly-signed-up user still looks
  // like a demo visitor to the client - onboarding's handleFinish would treat the session as the
  // tour, SKIP every cloud save, and never set the onboarded flag, trapping them in an infinite
  // re-onboarding loop with a book that only ever saved locally. Clearing it here (on every
  // authenticated request, regardless of how they signed in) makes the demo -> account handoff
  // clean. The local carryover snapshot is separate (localStorage), so this does not lose setup.
  if (user && request.cookies.get('lyra_demo')?.value === '1') {
    response.cookies.set('lyra_demo', '', { path: '/', maxAge: 0 });
  }

  // Mandatory onboarding: a signed-in user who hasn't finished onboarding is funnelled
  // into it and cannot reach the rest of the app until done. The flag lives on the
  // user's metadata (set when onboarding completes). The metadata read itself is free - it
  // rides on the auth.getUser() call already made above; that getUser() IS a network
  // round-trip to the Supabase Auth server per gated navigation, but this check adds none.
  const onboarded = Boolean(user?.user_metadata?.onboarded);
  if (user && !onboarded && !isPublic && !pathname.startsWith('/onboarding')) {
    // Returned as it is, so a page remembered for after setup stays remembered.
    if (pathname === DELETE_PAGE) return response;
    return rememberDestination(request, NextResponse.redirect(new URL('/onboarding', request.url)));
  }

  // An account that has finished setup does not get the whole questionnaire again from a plain
  // /onboarding link (board row 494): it starts from blanks, not from what they saved. Single
  // questions (?beat=...) and an explicit ?replay=1 still open, as they do on Solo above.
  const explicitSetup = request.nextUrl.searchParams.has('beat') || request.nextUrl.searchParams.get('replay') === '1';
  if (user && onboarded && pathname.startsWith('/onboarding') && !explicitSetup) {
    const home = NextResponse.redirect(new URL('/', request.url));
    // Carry over anything set on the way here (a refreshed session, the cleared demo cookie).
    for (const cookie of response.cookies.getAll()) home.cookies.set(cookie);
    return home;
  }

  return user && !isPublic && !pathname.startsWith('/onboarding') ? resumeDestination(request, response) : response;
}

export const config = {
  matcher: [
    // api/csp-report is left out: a browser posts policy reports there in the background, with no reader behind it.
    '/((?!_next/static|_next/image|api/csp-report|favicon.ico|manifest.webmanifest|sw.js|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
