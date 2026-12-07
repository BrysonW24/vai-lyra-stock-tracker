import { NextResponse } from 'next/server';
import { getDashboardData } from '@/lib/data';

/**
 * How many names Lyra has a score for right now - the same count the ticker page states for a name
 * it does not scan. Null when there is no live read, so a page never prints a sample or a zero.
 */
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const data = await getDashboardData();
    const count = data.mode === 'supabase' && data.signals.length > 0 ? data.signals.length : null;
    return NextResponse.json({ ok: true, count });
  } catch {
    return NextResponse.json({ ok: true, count: null });
  }
}
