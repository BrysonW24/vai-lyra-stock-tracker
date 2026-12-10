import { NextRequest, NextResponse } from 'next/server';
import { clientIp } from '@/lib/api/ai-guard';
import { rateLimitShared } from '@/lib/ratelimit';
import { SESSION_RE, StoreUnavailableError, listBriefingDates, loadBriefing, loadRecentBriefings, updatesAvailable } from '@/lib/updates/store';
import { todayHere } from '@/lib/today-here';
import { savedZone } from '@/lib/local-day-server';

export const dynamic = 'force-dynamic';

/** Recent briefings' sources count as covered for this many days (the worker's repeat check). */
const COVERED_DAYS = 7;
const MAX_COVERED = 400;
const MAX_HEADLINES = 60;

/**
 * What the app holds for the evening briefing - asked by the writer before it researches
 * (workers/stock_scanner/free_evening_briefing.py): whether the date in `?date=` has its briefing,
 * the source URLs recent briefings cited (so no page is written up twice in a week) and their
 * headlines. Public market-news metadata, nothing about any reader.
 */
export async function GET(request: NextRequest) {
  if (!updatesAvailable()) return NextResponse.json({ ok: false, reason: 'not_configured' }, { status: 503 });
  const limited = await rateLimitShared(`ip:${clientIp(request)}`, { scope: 'updates_briefing', capacity: 30, windowMs: 60_000 });
  if (!limited.allowed) {
    return NextResponse.json({ ok: false, reason: 'rate_limited' }, { status: 429, headers: { 'Retry-After': String(limited.retryAfterSec) } });
  }
  const date = request.nextUrl.searchParams.get('date');
  if (date !== null && !SESSION_RE.test(date)) return NextResponse.json({ ok: false, reason: 'bad_request' }, { status: 400 });

  try {
    const dates = await listBriefingDates();
    const latest = dates[0] ?? null;
    const published = date !== null && (await loadBriefing(date)) !== null;
    const since = date ?? latest ?? todayHere(new Date(), await savedZone());
    const floor = new Date(`${since}T00:00:00Z`);
    floor.setUTCDate(floor.getUTCDate() - COVERED_DAYS);
    const recent = (await loadRecentBriefings(Math.min(dates.length, COVERED_DAYS + 2))).filter((briefing) => briefing.date >= floor.toISOString().slice(0, 10));
    const covered: string[] = [];
    const headlines: string[] = [];
    for (const briefing of recent) {
      const items = Array.isArray(briefing.payload.items) ? (briefing.payload.items as Array<Record<string, unknown>>) : [];
      for (const item of items) {
        const headline = typeof item.headline === 'string' ? item.headline : '';
        if (headline && headlines.length < MAX_HEADLINES) headlines.push(`${headline} (${briefing.date})`);
        const sources = Array.isArray(item.sources) ? (item.sources as Array<Record<string, unknown>>) : [];
        for (const source of sources) {
          if (typeof source.url === 'string' && source.url && covered.length < MAX_COVERED) covered.push(source.url);
        }
      }
    }
    return NextResponse.json({ ok: true, date, published, latest, covered, headlines });
  } catch (error) {
    if (error instanceof StoreUnavailableError) return NextResponse.json({ ok: false, reason: 'not_configured' }, { status: 503 });
    return NextResponse.json({ ok: false, reason: 'error' }, { status: 500 });
  }
}
