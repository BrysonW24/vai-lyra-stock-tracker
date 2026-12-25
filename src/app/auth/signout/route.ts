import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { SIGNED_OUT, SIGNED_OUT_SECONDS, readSavedSignIn, savedSignIn, sessionOf } from '@/lib/auth/saved-sign-in';
import { tellService } from '@/lib/auth/sign-out';

/**
 * Opened by its address rather than pressed. It signs nobody out, because any link could then do it: it leads to
 * Account, where the Sign out button is. A visitor asking for Account is sent on to the welcome page.
 */
export function GET(request: Request) {
  return NextResponse.redirect(new URL('/account', request.url), { status: 307 });
}

export async function POST(request: Request) {
  const jar = await cookies();
  const saved = savedSignIn(jar.getAll());
  const session = sessionOf(readSavedSignIn(saved, process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || ''));
  if (session) jar.set(SIGNED_OUT, session, { path: '/', maxAge: SIGNED_OUT_SECONDS, sameSite: 'lax' });
  for (const { name } of saved) jar.set(name, '', { path: '/', maxAge: 0 });
  await tellService(saved);
  return NextResponse.redirect(new URL('/welcome', request.url), { status: 303 });
}
