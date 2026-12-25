import { NextRequest, NextResponse } from 'next/server';
import { chartAddress } from '@/lib/market/chart-address';
import { chartIsForAnotherCompany } from '@/lib/market/same-company';
import { isRetired } from '@/lib/retired-symbols';
import { readJsonCapped, SETTINGS_SAVE_BYTES } from '@/lib/api/body';
import { tooLargeAnswer } from '@/lib/api/size-limit';
import { cacheGet, cacheSet } from '@/lib/cache';
import { rateLimitShared } from '@/lib/ratelimit';
import { isTickerSymbol } from '@/lib/recent-tickers';
import { clientIp } from '@/lib/api/ai-guard';
import { parseChart } from '@/lib/world/fetch';
import type { PriceSeries } from '@/lib/trade-journal';

/** Two years of public daily closes for one symbol, so the journal can look 30 and 90 days on. */

export const dynamic = 'force-dynamic';

const KEEP_SECONDS = 6 * 3600;

/** The app asks by POST, so a ticker is not kept in host logs as part of a web address. */
export async function POST(request: NextRequest) {
  const { body, tooLarge } = await readJsonCapped<{ symbol?: unknown }>(request, SETTINGS_SAVE_BYTES);
  if (tooLarge) return tooLargeAnswer('That is too long to be a ticker.');
  return closes(request, typeof body?.symbol === 'string' ? body.symbol : '');
}

export async function GET(request: NextRequest) {
  return closes(request, request.nextUrl.searchParams.get('symbol') ?? '');
}

async function closes(request: NextRequest, asked: string) {
  const limited = await rateLimitShared(`ip:${clientIp(request)}`, { scope: 'trade-prices', capacity: 60, windowMs: 60_000 });
  if (!limited.allowed) return NextResponse.json({ ok: false }, { status: 429 });
  const symbol = asked.toUpperCase().trim();
  if (!isTickerSymbol(symbol)) return NextResponse.json({ ok: false }, { status: 400 });

  // A retired ticker may now be another company, so its closes are never asked for.
  if (await isRetired(symbol)) return NextResponse.json({ ok: true, series: null });

  const key = `trades:closes:${symbol}`;
  const kept = await cacheGet<PriceSeries>(key);
  if (kept) return NextResponse.json({ ok: true, series: kept });
  try {
    const res = await fetch(chartAddress(symbol, 'range=2y&interval=1d'), {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      cache: 'no-store',
      signal: AbortSignal.timeout(6_000),
    });
    const body: unknown = res.ok ? await res.json() : null;
    const bars = (await chartIsForAnotherCompany(symbol, body)) ? null : parseChart(body);
    if (!bars) return NextResponse.json({ ok: true, series: null });
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: bars.timezone, year: 'numeric', month: '2-digit', day: '2-digit' });
    const series: PriceSeries = { dates: bars.times.map((time) => day.format(new Date(time * 1000))), closes: bars.closes };
    await cacheSet(key, series, KEEP_SECONDS);
    return NextResponse.json({ ok: true, series });
  } catch {
    return NextResponse.json({ ok: true, series: null });
  }
}
