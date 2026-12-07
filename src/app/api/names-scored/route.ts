import { NextResponse } from 'next/server';
import { cacheGet, cacheSet } from '@/lib/cache';
import { getDashboardData } from '@/lib/data';

/**
 * How many names Lyra has a score for right now - the same count the ticker page states for a name
 * it does not scan. Null when there is no live read, so a page never prints a sample or a zero.
 */
export const dynamic = 'force-dynamic';

// Anyone can call this and the read behind it is the whole dashboard, so one count serves everyone for
// an hour (the scan is hourly). Only a real count is kept.
const KEY = 'names-scored:count';
const KEEP_SECONDS = 3600;

export async function GET() {
  try {
    const kept = await cacheGet<number>(KEY);
    if (kept) return NextResponse.json({ ok: true, count: kept });
    const data = await getDashboardData();
    const count = data.mode === 'supabase' && data.signals.length > 0 ? data.signals.length : null;
    if (count !== null) await cacheSet(KEY, count, KEEP_SECONDS);
    return NextResponse.json({ ok: true, count });
  } catch {
    return NextResponse.json({ ok: true, count: null });
  }
}
