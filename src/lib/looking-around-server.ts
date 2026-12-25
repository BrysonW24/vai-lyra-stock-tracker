import { cookies } from 'next/headers';
import { lookingAround, type LookingAround } from '@/lib/looking-around';
import { getSessionUser } from '@/lib/supabase/server';

/**
 * The server's answer for this request. Someone who has just signed in still sends the tour's cookie once
 * (the middleware clears it in this same response), so the session is read before the note is drawn for
 * them. It is read only for a request that carries that cookie: nobody else pays for it.
 */
export async function lookingAroundNow(): Promise<LookingAround> {
  const jar = await cookies();
  const solo = !(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const found = lookingAround((name) => jar.get(name)?.value, solo);
  if (found !== 'demo') return found;
  return (await getSessionUser().catch(() => null)) ? null : found;
}

/** Whether this request carries the tour's cookie, on a site with accounts. Outside a request nobody is on the tour. */
export async function onTourNow(): Promise<boolean> {
  if (!(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)) return false;
  try {
    return (await cookies()).get('lyra_demo')?.value === '1';
  } catch {
    return false;
  }
}
