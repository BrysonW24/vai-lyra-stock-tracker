import type { DashboardData } from '@/types/scanner';
import type { MarketContextSnapshot } from '@/lib/market-context';
import type { CalendarDataset } from '@/lib/calendar-live';
import type { StoryCatalyst, StoryHeadline, StoryInputs, StorySignal, StorySnapshot } from './build-facts';

/** What the server sends: StoryInputs with plain-JSON values. The reader's browser adds the zone and composes. */
export type StoryPayload = Omit<StoryInputs, 'now' | 'timeZone'> & { now: string; mode: DashboardData['mode'] };

const upper = (s: string): string => s.toUpperCase();

/**
 * The most recent US cash close (16:00 New York) at or before `now`, as an ISO instant. Weekends are
 * skipped; exchange holidays are not known here, so on one the instant can be a day early - which only
 * makes the headline window wider, never narrower. Used so a headline from before the last close is not
 * told as the reason for today's move.
 */
export function previousUsClose(now: Date): string {
  const zone = 'America/New_York';
  const parts = (d: Date) => {
    const f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', weekday: 'short' }).formatToParts(d);
    const get = (t: string) => f.find((p) => p.type === t)?.value ?? '';
    return { date: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) % 24, weekday: get('weekday') };
  };
  const closeOn = (date: string): Date => {
    // 16:00 New York is 20:00Z in daylight time and 21:00Z otherwise: take the one that reads 16 there.
    const [y, m, d] = date.split('-').map(Number);
    for (const hourUtc of [20, 21]) {
      const candidate = new Date(Date.UTC(y, m - 1, d, hourUtc));
      if (parts(candidate).hour === 16) return candidate;
    }
    return new Date(Date.UTC(y, m - 1, d, 21));
  };
  let cursor = new Date(now.getTime());
  for (let i = 0; i < 10; i += 1) {
    const p = parts(cursor);
    if (p.weekday !== 'Sat' && p.weekday !== 'Sun') {
      const close = closeOn(p.date);
      if (close.getTime() <= now.getTime()) return close.toISOString();
    }
    cursor = new Date(cursor.getTime() - 86_400_000);
  }
  return closeOn(parts(now).date).toISOString();
}

export function snapshotForStory(snapshot: MarketContextSnapshot): StorySnapshot {
  return {
    capturedAt: snapshot.capturedAt,
    source: snapshot.source,
    regime: snapshot.regime,
    sp500ChangePct: snapshot.sp500ChangePct,
    nasdaqChangePct: snapshot.nasdaqChangePct,
    dowChangePct: snapshot.dowChangePct,
    vixPrice: snapshot.vixPrice,
    vixChangePct: snapshot.vixChangePct,
    oilChangePct: snapshot.oilChangePct,
    yield10yChangePct: snapshot.yield10yChangePct,
    goldChangePct: snapshot.goldChangePct,
  };
}

export function signalsForStory(data: DashboardData): StorySignal[] {
  return data.signals.map((s) => ({
    symbol: s.symbol,
    companyName: s.companyName,
    score: s.score,
    scoreDelta: s.scoreDelta,
    status: String(s.status),
    priceChange1d: s.priceChange1d,
    lastUpdated: s.lastUpdated,
    dataSource: s.sample || data.mode === 'demo' ? 'sample' : 'live',
  }));
}

export function catalystsForStory(calendar: CalendarDataset | null): StoryCatalyst[] {
  if (!calendar || calendar.unavailable) return [];
  return calendar.events.map((e) => ({
    id: e.id,
    title: e.title,
    date: e.date,
    dateConfidence: 'confirmed',
    tickers: e.ticker ? [upper(e.ticker)] : [],
    category: e.type,
    dataSource: calendar.source === 'live' ? 'live' : 'sample',
  }));
}

/** Only an http(s) link is kept: a headline with no safe page to open cannot be traced, so it is not told. */
export function headlinesForStory(rows: Array<{ title: string | null; source: string | null; url: string | null; published_at: string | null }>): StoryHeadline[] {
  const out: StoryHeadline[] = [];
  for (const row of rows) {
    const { title, source, url, published_at: at } = row;
    if (!title || !source || !url || !at) continue;
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') continue;
    } catch {
      continue;
    }
    out.push({ headline: title, source, url, at });
  }
  return out;
}

export function payloadForStory(input: {
  now: Date;
  data: DashboardData;
  snapshot: MarketContextSnapshot | null;
  calendar: CalendarDataset | null;
  news: StoryHeadline[];
}): StoryPayload {
  const { now, data, snapshot, calendar, news } = input;
  const signedIn = data.mode === 'supabase' && !data.unavailable;
  return {
    now: now.toISOString(),
    mode: data.mode,
    snapshot: snapshot ? snapshotForStory(snapshot) : null,
    signals: data.unavailable ? [] : signalsForStory(data),
    held: signedIn ? data.portfolio.map((h) => upper(h.symbol)) : [],
    watched: signedIn ? data.watchlist.map((w) => upper(w.symbol)) : [],
    catalysts: catalystsForStory(calendar),
    headlines: news,
    official: [],
    crossovers: [],
    previousCloseAt: previousUsClose(now),
  };
}
