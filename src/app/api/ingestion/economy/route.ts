import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { sharedStoreConfigured } from '@/lib/cache';
import { refreshAbsFigures } from '@/lib/economy/refresh';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function secretMatches(supplied: string | null): boolean {
  const configured = Buffer.from(process.env.NOTIFICATION_DISPATCH_SECRET ?? '');
  const given = Buffer.from(supplied ?? '');
  return configured.length > 0 && configured.length === given.length && timingSafeEqual(configured, given);
}

/**
 * The daily read of the ABS's figures into the shared store, called by .github/workflows/economy-figures.yml with the
 * secret the app and its jobs already share. The answer is counts only: the job's log is public.
 *
 * 502 when the ABS gave nothing on a day it should have answered, so the job goes red. Inside the shutdown the ABS
 * announced, nothing is what is expected. Either way the copies already held stay.
 */
export async function POST(request: Request) {
  if (!secretMatches(request.headers.get('x-notification-secret'))) return NextResponse.json({ ok: false, reason: 'unauthorized' }, { status: 401 });
  // Without the shared store a copy would live in this one server's memory, where no page would find it.
  if (!sharedStoreConfigured()) return NextResponse.json({ ok: false, reason: 'no_shared_store' }, { status: 503 });
  const counts = await refreshAbsFigures();
  const ok = counts.read > 0 || counts.switchedOff;
  return NextResponse.json({ ok, ...counts }, { status: ok ? 200 : 502 });
}
