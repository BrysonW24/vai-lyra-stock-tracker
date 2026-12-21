/**
 * Live Smart Money - Finnhub news -> AI gateway extraction of small-cap backing events.
 *
 * Server-only. The free pool extracts backing events from Finnhub headlines. When
 * extraction is unavailable, the page can still show the source headlines.
 */

import type { SmartMoneyItem } from '@/lib/smart-money';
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
 * The model reads headlines; it must not write dates. Each extracted event takes its date, outlet, link and words
 * from the feed's own headline that names the company (newest first, as the feed lists them). An event no
 * headline names is dropped: it cannot be traced to anything the feed said.
 */
export function stampFromFeed(items: SmartMoneyItem[], news: FinnhubNews[]): SmartMoneyItem[] {
  const out: SmartMoneyItem[] = [];
  for (const item of items) {
    const origin = news.find((n) => hasSource(n) && groundedInHeadline(item, n.headline));
    if (!origin) continue;
    out.push({
      ...item,
      date: new Date(origin.datetime * 1000).toISOString(),
      source: origin.source || 'Finnhub',
      url: origin.url,
      headline: origin.headline,
    });
  }
  return out;
}

function hasSource(news: FinnhubNews): boolean {
  return Boolean(news.headline) && news.datetime > 0 && Number.isFinite(new Date(news.datetime * 1000).getTime())
    && /^https?:\/\//i.test(news.url ?? '');
}

type SourceHeadline = Pick<FinnhubNews, 'headline' | 'datetime' | 'url' | 'source'>;

type SmartMoneyRead =
  | { status: 'extracted'; items: SmartMoneyItem[]; readAt: string }
  | { status: 'headlines'; headlines: SourceHeadline[]; readAt: string }
  | { status: 'unavailable' };

/** The shared read keeps the time of the source read across page renders. */
const CACHE_KEY = `smart-money:${SMART_MONEY_EXTRACTION.promptVersion}`;
const CACHE_TTL_SECONDS = 60 * 60;
const FALLBACK_TTL_SECONDS = 60;
let pendingRead: Promise<SmartMoneyRead> | undefined;

async function readSmartMoney(): Promise<SmartMoneyRead> {
  const finnhubKey = process.env.FINNHUB_API_KEY;
  if (!finnhubKey) return { status: 'unavailable' };

  const res = await fetch(`https://finnhub.io/api/v1/news?category=general&token=${finnhubKey}`, {
    next: { revalidate: 600 },
    signal: AbortSignal.timeout(5_000),
  });
  if (!res.ok) return { status: 'unavailable' };

  // Capture when Finnhub answered, before decoding or model latency. The cache keeps this value.
  const readAt = new Date().toISOString();
  const news = ((await res.json()) as FinnhubNews[]).filter(hasSource).slice(0, 40);
  const fallback: SmartMoneyRead = {
    status: 'headlines',
    headlines: news.map(({ headline, datetime, url, source }) => ({ headline, datetime, url, source })),
    readAt,
  };
  // The shared system read has no entitlement or caller key. It uses the same pool caps as chat.
  const creds = resolveAiCredentials(undefined, { authenticated: false, aiIncluded: false, allowFreePool: true, component: 'smart_money' });
  if (creds.source !== 'free_pool' || news.length === 0) return fallback;

  try {
    const reply = await askModel(
      SMART_MONEY_EXTRACTION,
      { headlines: news.map((n) => n.headline) },
      { creds, identity: 'system:smart-money' },
    );
    if (reply.ok) {
      const items = stampFromFeed(reply.value, news);
      if (items.length === reply.value.length) return { status: 'extracted', items, readAt };
    }
  } catch {
    // Provider and validation failures leave the sourced headlines intact.
  }
  return fallback;
}

export async function fetchLiveSmartMoney(): Promise<SmartMoneyRead> {
  const cached = await cacheGet<SmartMoneyRead>(CACHE_KEY);
  if (cached) return cached;

  // Concurrent renders in one instance share the same refresh.
  pendingRead ??= readSmartMoney()
    .catch((): SmartMoneyRead => ({ status: 'unavailable' }))
    .then(async (read) => {
      await cacheSet(CACHE_KEY, read, read.status === 'extracted' ? CACHE_TTL_SECONDS : FALLBACK_TTL_SECONDS);
      return read;
    })
    .finally(() => { pendingRead = undefined; });
  return pendingRead;
}
