/**
 * Live Smart Money - Finnhub news -> AI gateway extraction of small-cap backing events.
 *
 * Server-only. Gated on FINNHUB_API_KEY + ANTHROPIC_API_KEY; with neither it returns the
 * illustrative sample (live=false) so demo mode stays honest. The AI is given ONLY real
 * headlines and asked to extract structured backing events into the SmartMoneyItem shape.
 */

import { SMART_MONEY, type SmartMoneyItem } from '@/lib/smart-money';
import { askModel } from '@/lib/ai/model';
import { SMART_MONEY_EXTRACTION } from '@/lib/ai/prompts/smart-money';
import { cacheGet, cacheSet } from '@/lib/cache';

interface FinnhubNews {
  headline: string;
  summary: string;
  datetime: number;
  url: string;
  source: string;
}

/** One extraction serves every viewer for an hour: this is a paid key behind a page view. */
const CACHE_KEY = `smart-money:${SMART_MONEY_EXTRACTION.promptVersion}`;
const CACHE_TTL_SECONDS = 60 * 60;

export async function fetchLiveSmartMoney(): Promise<{ items: SmartMoneyItem[]; live: boolean }> {
  const finnhubKey = process.env.FINNHUB_API_KEY;
  const aiKey = process.env.ANTHROPIC_API_KEY;
  if (!finnhubKey || !aiKey) return { items: SMART_MONEY, live: false };

  try {
    const cached = await cacheGet<SmartMoneyItem[]>(CACHE_KEY);
    if (cached?.length) return { items: cached, live: true };

    const res = await fetch(`https://finnhub.io/api/v1/news?category=general&token=${finnhubKey}`, {
      next: { revalidate: 600 },
    });
    if (!res.ok) return { items: SMART_MONEY, live: false };

    const news = (await res.json()) as FinnhubNews[];
    const reply = await askModel(
      SMART_MONEY_EXTRACTION,
      { headlines: news.slice(0, 40).map((n) => n.headline) },
      // The house's paid key: the door charges the daily house budget and never retries a 429.
      { creds: { provider: 'anthropic', apiKey: aiKey, source: 'hosted_anthropic' }, identity: 'system:smart-money' },
    );
    if (!reply.ok) return { items: SMART_MONEY, live: false };
    await cacheSet(CACHE_KEY, reply.value, CACHE_TTL_SECONDS);
    return { items: reply.value, live: true };
  } catch {
    return { items: SMART_MONEY, live: false };
  }
}
