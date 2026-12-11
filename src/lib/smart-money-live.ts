/**
 * Live Smart Money - Finnhub news -> AI gateway extraction of small-cap backing events.
 *
 * Server-only. Gated on FINNHUB_API_KEY + the free pool of open models (no paid key); without
 * them it returns the marked example rows (live=false) so demo mode stays honest. The AI is given ONLY real
 * headlines and asked to extract structured backing events into the SmartMoneyItem shape.
 */

import { SMART_MONEY, type SmartMoneyItem } from '@/lib/smart-money';
import { askModel } from '@/lib/ai/model';
import { resolveAiCredentials } from '@/lib/ai/credentials';
import { SMART_MONEY_EXTRACTION, groundedInHeadline } from '@/lib/ai/prompts/smart-money';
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
    const origin = news.find((n) => Number.isFinite(n.datetime) && n.datetime > 0 && groundedInHeadline(item, n.headline));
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

/** One extraction serves every viewer for an hour: a model call must never sit behind a page view. */
const CACHE_KEY = `smart-money:v2:${SMART_MONEY_EXTRACTION.promptVersion}`;

/** What one read keeps: the events and the moment the feed was actually read (never the page's render time). */
interface SmartMoneyRead {
  items: SmartMoneyItem[];
  readAt: string;
}
const CACHE_TTL_SECONDS = 60 * 60;

export async function fetchLiveSmartMoney(): Promise<{ items: SmartMoneyItem[]; live: boolean; readAt: string | null }> {
  const finnhubKey = process.env.FINNHUB_API_KEY;
  // The open models answer (row 531): the free pool needs no Anthropic key. No pool, no live rows.
  const creds = resolveAiCredentials({ provider: 'openai' }, { authenticated: false, aiIncluded: false, allowFreePool: true });
  if (!finnhubKey || creds.source !== 'free_pool') return { items: SMART_MONEY, live: false, readAt: null };

  try {
    const cached = await cacheGet<SmartMoneyRead>(CACHE_KEY);
    if (cached?.items) return { items: cached.items, live: true, readAt: cached.readAt ?? null };

    const res = await fetch(`https://finnhub.io/api/v1/news?category=general&token=${finnhubKey}`, {
      next: { revalidate: 600 },
    });
    if (!res.ok) return { items: SMART_MONEY, live: false, readAt: null };

    const readAt = new Date().toISOString();
    const news = ((await res.json()) as FinnhubNews[]).filter((n) => n.headline && /^https?:\/\//i.test(n.url ?? '')).slice(0, 40);
    const reply = await askModel(
      SMART_MONEY_EXTRACTION,
      { headlines: news.map((n) => n.headline) },
      { creds, identity: 'system:smart-money' },
    );
    if (reply.ok) {
      const stamped = stampFromFeed(reply.value, news);
      await cacheSet(CACHE_KEY, { items: stamped, readAt } satisfies SmartMoneyRead, CACHE_TTL_SECONDS);
      return { items: stamped, live: true, readAt };
    }
    // The model answered and nothing in today's headlines is a backing event: say so, never fill with examples.
    if (reply.failed === 'check' && reply.reason === 'no_grounded_rows') {
      await cacheSet(CACHE_KEY, { items: [], readAt } satisfies SmartMoneyRead, CACHE_TTL_SECONDS);
      return { items: [], live: true, readAt };
    }
    return { items: SMART_MONEY, live: false, readAt: null };
  } catch {
    return { items: SMART_MONEY, live: false, readAt: null };
  }
}
