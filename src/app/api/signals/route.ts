import { type NextRequest, NextResponse } from 'next/server';
import { readJsonCapped, SETTINGS_SAVE_BYTES } from '@/lib/api/body';
import { tooLargeAnswer } from '@/lib/api/size-limit';
import { GET as bySymbol } from './[symbol]/route';

/**
 * The same per-symbol refresh as GET /api/signals/[symbol], with the ticker in the body. A web
 * address is kept in host logs, so the app asks this way: the logs do not list which names a reader
 * looked up. The GET route stays for anything outside the app that calls it.
 */
export async function POST(request: NextRequest) {
  const { body, tooLarge } = await readJsonCapped<{ symbol?: unknown }>(request, SETTINGS_SAVE_BYTES);
  if (tooLarge) return tooLargeAnswer('That is too long to be a ticker.');
  if (typeof body?.symbol !== 'string') return NextResponse.json({ ok: false, reason: 'bad_symbol' }, { status: 400 });
  return bySymbol(request, { params: Promise.resolve({ symbol: body.symbol }) });
}
