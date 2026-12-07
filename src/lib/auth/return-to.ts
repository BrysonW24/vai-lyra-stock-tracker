import { type NextRequest, NextResponse } from 'next/server';
import { safeInternalPath } from '@/lib/auth/safe-redirect';

/**
 * Keep the screen a reader was heading to while the site gate takes them through sign-in or setup.
 * A link in a Telegram update opens a browser with no session, so without this every first tap
 * ended on home. The gate remembers the path here and hands it back when they next reach home,
 * which is where sign-in, the email confirm link, setup and "look around first" all finish.
 */
export const RETURN_COOKIE = 'lyra_next';
const MAX_AGE_SECONDS = 30 * 60;

/** A path on this site, or null. The cookie is editable by its owner, so it is checked on every read. */
export function internalDestination(value: string | undefined, base: string): URL | null {
  const path = safeInternalPath(value ?? null);
  if (path === '/') return null;
  const target = new URL(path, base);
  // The URL parser drops tabs and newlines, which can turn "/<tab>/host" into another origin.
  return target.origin === new URL(base).origin ? target : null;
}

/** Call on a redirect away from a page the reader asked for. */
export function rememberDestination(request: NextRequest, redirect: NextResponse): NextResponse {
  const { pathname, search } = request.nextUrl;
  // Only a page the reader opened. The router's own background fetches must not overwrite it.
  if (pathname !== '/' && request.headers.get('accept')?.includes('text/html')) {
    redirect.cookies.set(RETURN_COOKIE, `${pathname}${search}`, {
      path: '/',
      maxAge: MAX_AGE_SECONDS,
      sameSite: 'lax',
      httpOnly: true,
    });
  }
  return redirect;
}

/** Call when the reader is through the gate: home becomes the remembered screen, once. */
export function resumeDestination(request: NextRequest, response: NextResponse): NextResponse {
  const saved = request.cookies.get(RETURN_COOKIE)?.value;
  if (!saved) return response;
  const target = internalDestination(saved, request.url);
  const out = request.nextUrl.pathname === '/' && target ? NextResponse.redirect(target) : response;
  if (out !== response) response.cookies.getAll().forEach((cookie) => out.cookies.set(cookie));
  out.cookies.set(RETURN_COOKIE, '', { path: '/', maxAge: 0 });
  return out;
}
