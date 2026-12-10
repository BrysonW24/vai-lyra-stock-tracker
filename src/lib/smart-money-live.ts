/**
 * Live Smart Money - Finnhub news -> AI gateway extraction of small-cap backing events.
 *
 * Server-only. Gated on FINNHUB_API_KEY + ANTHROPIC_API_KEY; with neither it returns the
 * illustrative sample (live=false) so demo mode stays honest. The AI is given ONLY real
 * headlines and asked to extract structured backing events into the SmartMoneyItem shape.
 */

import { SMART_MONEY, type SmartMoneyItem } from '@/lib/smart-money';
import { askModel } from '@/lib/ai/model';
import { SMART_MONEY_EXTRACTION, namedInHeadlines } from '@/lib/ai/prompts/smart-money';
import { cacheGet, cacheSet } from '@/lib/cache';

export interface FinnhubNews {
  headline: string;
  summary: string;
  datetime: number;
  url: string;
  source: string;
}

/**
 * The model reads headlines; it must not write dates. Each extracted event takes its date, outlet and link
 * from the feed's own headline that names the company (newest first, as the feed lists them). An event no
 * headline names is dropped: it cannot be traced to anything the feed said.
 */
export function stampFromFeed(items: SmartMoneyItem[], news: FinnhubNews[]): SmartMoneyItem[] {
  const out: SmartMoneyItem[] = [];
  for (const item of items) {
    const origin = news.find((n) => Number.isFinite(n.datetime) && n.datetime > 0 && namedInHeadlines(item, [n.headline]));
    if (!origin) continue;
    out.push({
      ...item,
      date: new Date(origin.datetime * 1000).toISOString(),
      source: origin.source || item.source,
      ...(origin.url ? { url: origin.url } : {}),
    });
  }
  return out;
}

/** One extraction serves every viewer for an hour: this is a paid key behind a page view. */
const CACHE_KEY = `smart-money:v2:${SMART_MONEY_EXTRACTION.promptVersion}`;

/** What one read keeps: the events and the moment the feed was actually read (never the page's render time). */
interface SmartMoneyRead {
  items: SmartMoneyItem[];
  readAt: string;
}
const CACHE_TTL_SECONDS = 60 * 60;

export async function fetchLiveSmartMoney(): Promise<{ items: SmartMoneyItem[]; live: boolean; readAt: string | null }> {
  const finnhubKey = process.env.FINNHUB_API_KEY;
  const aiKey = process.env.ANTHROPIC_API_KEY;
  if (!finnhubKey || !aiKey) return { items: SMART_MONEY, live: false, readAt: null };

  try {
    const cached = await cacheGet<SmartMoneyRead>(CACHE_KEY);
    if (cached?.items?.length) return { items: cached.items, live: true, readAt: cached.readAt ?? null };

    const res = await fetch(`https://finnhub.io/api/v1/news?category=general&token=${finnhubKey}`, {
      next: { revalidate: 600 },
    });
    if (!res.ok) return { items: SMART_MONEY, live: false, readAt: null };

    const readAt = new Date().toISOString();
    const news = (await res.json()) as FinnhubNews[];
    const reply = await askModel(
      SMART_MONEY_EXTRACTION,
      { headlines: news.slice(0, 40).map((n) => n.headline) },
      // The house's paid key: the door charges the daily house budget and never retries a 429.
      { creds: { provider: 'anthropic', apiKey: aiKey, source: 'hosted_anthropic' }, identity: 'system:smart-money' },
    );
    if (!reply.ok) return { items: SMART_MONEY, live: false, readAt: null };
    const stamped = stampFromFeed(reply.value, news.slice(0, 40));
    await cacheSet(CACHE_KEY, { items: stamped, readAt } satisfies SmartMoneyRead, CACHE_TTL_SECONDS);
    return { items: stamped, live: true, readAt };
  } catch {
    return { items: SMART_MONEY, live: false, readAt: null };
  }
}
