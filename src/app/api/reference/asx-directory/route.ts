import { NextResponse, type NextRequest } from 'next/server';
import { asxFeedEnabled, readAsxDirectory } from '@/lib/market/eodhd-asx';
import { publishSecret, SIGNATURE_HEADER, verifySignature } from '@/lib/updates/publish-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_DIRECTORY = 5000;
const PRIVATE = { 'cache-control': 'private, no-store' };
const SIGNED_PURPOSE = 'GET /api/reference/asx-directory';

/** One signed weekly service read; the EODHD key and shared daily quota stay inside the app. */
export async function GET(request: NextRequest) {
  const secret = publishSecret();
  if (!secret) return NextResponse.json({ ok: false, status: 'unavailable' }, { status: 503, headers: PRIVATE });
  if (!verifySignature(secret, request.headers.get(SIGNATURE_HEADER), SIGNED_PURPOSE).ok) {
    return NextResponse.json({ ok: false, status: 'unauthorized' }, { status: 401, headers: PRIVATE });
  }
  if (!asxFeedEnabled()) {
    return NextResponse.json({ ok: true, status: 'disabled', stocks: [] }, { headers: PRIVATE });
  }
  let stocks: Awaited<ReturnType<typeof readAsxDirectory>>;
  try {
    stocks = await readAsxDirectory();
  } catch {
    // Cache/provider failures can include the credential URL; never return their text.
    return NextResponse.json({ ok: false, status: 'unavailable' }, { status: 503, headers: PRIVATE });
  }
  // A failed or capped read must never be mistaken for an empty exchange and erase old rows.
  if (!stocks.length || stocks.length > MAX_DIRECTORY) {
    return NextResponse.json({ ok: false, status: 'unavailable' }, { status: 503, headers: PRIVATE });
  }
  return NextResponse.json({ ok: true, status: 'ready', stocks }, { headers: PRIVATE });
}
