import { type NextRequest, NextResponse } from 'next/server';
import { GET as bySymbol } from './[symbol]/route';

/**
 * The same per-symbol refresh as GET /api/signals/[symbol], with the ticker in the body. A web
 * address is kept in host logs, so the app asks this way: the logs do not list which names a reader
 * looked up. The GET route stays for anything outside the app that calls it.
 */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { symbol?: unknown } | null;
  if (typeof body?.symbol !== 'string') return NextResponse.json({ ok: false, reason: 'bad_symbol' }, { status: 400 });
  return bySymbol(request, { params: Promise.resolve({ symbol: body.symbol }) });
}
