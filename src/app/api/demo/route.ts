import { NextResponse } from 'next/server';

/**
 * "Try the read-only demo" for CONFIGURED deployments. With Supabase configured the middleware walls
 * every product route behind auth, so this sets the read-only demo cookie the middleware honours and
 * opens the app itself. It used to run the whole setup questionnaire first, which read as "the demo
 * dropped me into setup" (13 Dec walk). Read-only stays enforced where it always was: every write API
 * requires a session (401) and the UI degrades those gracefully.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  // ?fresh=1 - the reset switch: forget the toured/onboarded stamps and replay the setup journey
  // from the very first beat (the onboarding page also clears its resume checkpoint when it
  // sees fresh=1). For reviewing the flow, demos, and screenshots - repeatable forever.
  const fresh = url.searchParams.get('fresh') === '1';

  const response = NextResponse.redirect(new URL(fresh ? '/onboarding?fresh=1' : '/', request.url));
  response.cookies.set('lyra_demo', '1', { path: '/', maxAge: 60 * 60 * 24 * 7, sameSite: 'lax' });
  if (fresh) {
    response.cookies.set('lyra_demo_toured', '', { path: '/', maxAge: 0 });
    response.cookies.set('lyra_onboarded', '', { path: '/', maxAge: 0 });
  }
  return response;
}
