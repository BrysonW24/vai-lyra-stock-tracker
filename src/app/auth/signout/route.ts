import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { savedSignIn, tellService } from '@/lib/auth/sign-out';

export async function POST(request: Request) {
  const jar = await cookies();
  const saved = savedSignIn(jar.getAll());
  for (const { name } of saved) jar.set(name, '', { path: '/', maxAge: 0 });
  await tellService(saved);
  return NextResponse.redirect(new URL('/welcome', request.url), { status: 303 });
}
