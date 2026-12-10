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
import { SMART_MONEY_EXTRACTION } from '@/lib/ai/prompts/smart-money';
import { cacheGet, cacheSet } from '@/lib/cache';

interface FinnhubNews {
  headline: string;
  summary: string;
  datetime: number;
  url: string;
  source: string;
}

/** One extraction serves every viewer for an hour: a model call must never sit behind a page view. */
const CACHE_KEY = `smart-money:${SMART_MONEY_EXTRACTION.promptVersion}`;
const CACHE_TTL_SECONDS = 60 * 60;

export async function fetchLiveSmartMoney(): Promise<{ items: SmartMoneyItem[]; live: boolean }> {
  const finnhubKey = process.env.FINNHUB_API_KEY;
  // The open models answer (row 531): the free pool needs no Anthropic key. No pool, no live rows.
  const creds = resolveAiCredentials({ provider: 'openai' }, { authenticated: false, aiIncluded: false, allowFreePool: true });
  if (!finnhubKey || creds.source !== 'free_pool') return { items: SMART_MONEY, live: false };

  try {
    const cached = await cacheGet<SmartMoneyItem[]>(CACHE_KEY);
    if (cached) return { items: cached, live: true };

    const res = await fetch(`https://finnhub.io/api/v1/news?category=general&token=${finnhubKey}`, {
      next: { revalidate: 600 },
    });
    if (!res.ok) return { items: SMART_MONEY, live: false };

    const news = ((await res.json()) as FinnhubNews[]).filter((n) => n.headline && /^https?:\/\//i.test(n.url ?? '')).slice(0, 40);
    const reply = await askModel(
      SMART_MONEY_EXTRACTION,
      { headlines: news.map((n) => n.headline), articles: news.map((n) => ({ url: n.url, source: n.source, datetime: n.datetime })) },
      { creds, identity: 'system:smart-money' },
    );
    if (reply.ok) {
      await cacheSet(CACHE_KEY, reply.value, CACHE_TTL_SECONDS);
      return { items: reply.value, live: true };
    }
    // The model answered and nothing in today's headlines is a backing event: say so, never fill with examples.
    if (reply.failed === 'check' && reply.reason === 'no_grounded_rows') {
      await cacheSet(CACHE_KEY, [], CACHE_TTL_SECONDS);
      return { items: [], live: true };
    }
    return { items: SMART_MONEY, live: false };
  } catch {
    return { items: SMART_MONEY, live: false };
  }
}
