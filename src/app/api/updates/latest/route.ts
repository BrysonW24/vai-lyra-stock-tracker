import { NextResponse } from 'next/server';
import { loadSavedRead } from '@/lib/updates/saved-read';
import { StoreUnavailableError, loadLatestRead, updatesAvailable } from '@/lib/updates/store';

export const dynamic = 'force-dynamic';

/**
 * The newest published market read, as the Updates page shows it. Public: it is the same for everyone.
 * When the store does not answer, the database's copy of the last published read is given, marked `saved`.
 */
export async function GET() {
  if (!updatesAvailable()) return NextResponse.json({ ok: false, reason: 'not_configured' }, { status: 503 });
  try {
    const read = await loadLatestRead();
    return NextResponse.json({ ok: true, read }, { headers: { 'Cache-Control': 'public, max-age=60' } });
  } catch (error) {
    if (error instanceof StoreUnavailableError) return NextResponse.json({ ok: false, reason: 'not_configured' }, { status: 503 });
    const read = await loadSavedRead().catch(() => null);
    if (read) return NextResponse.json({ ok: true, read, saved: true }, { headers: { 'Cache-Control': 'no-store' } });
    return NextResponse.json({ ok: false, reason: 'error' }, { status: 500 });
  }
}
