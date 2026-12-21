/** Optional sources for a company question. Stored reads only, no market or model calls here. */
import { getTickerFundamentals, type FundamentalsRead } from '@/lib/fundamentals-live';
import { readNewContracts, type NewContractList } from '@/lib/ingestion/new-contracts';
import { getIntelligenceLive, type IntelligenceDataset } from '@/lib/intelligence-live';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { sourceText, type ResearchLine, type CompanyResearch } from './company-research';

const DAY = 86_400_000;

function fromWeek(value: string, now: number) {
  const age = now - Date.parse(value);
  return age >= 0 && age <= 7 * DAY;
}

function original(href?: string) {
  if (!href || href.length > 2048) return;
  try {
    const url = new URL(href);
    if (url.protocol === 'https:' && !url.username && !url.password && url.pathname !== '/') return url.href;
  } catch { return; }
}

export function storedLines(symbol: string, now: number, news?: IntelligenceDataset, company?: FundamentalsRead, awards?: NewContractList): ResearchLine[] {
  const lines: ResearchLine[] = [];
  if (company?.status === 'ok' && company.fundamentals.symbol === symbol) {
    const f = company.fundamentals;
    const age = now - Date.parse(f.snapshotDate);
    const metrics = [['Revenue growth year on year', f.revenueGrowthPct], ['EPS growth year on year', f.epsGrowthPct], ['Operating margin', f.operatingMarginPct]] as const;
    const figures = metrics.flatMap(([label, n]) => Number.isFinite(n) ? [label + ' ' + Number(n!.toFixed(2)) + '%'] : []);
    if (figures.length && /^\d{4}-\d{2}-\d{2}$/.test(f.snapshotDate) && age >= 0 && age <= 120 * DAY) {
      lines.push({ title: 'Finnhub snapshot, ' + f.snapshotDate, detail: figures.join('. ') + '.' });
    }
  }
  const contract = awards?.status === 'ok' && awards.contracts.find((c) =>
    c.tickers.includes(symbol) && fromWeek(c.awardedOn, now) && sourceText(c.agency, 110) &&
    /^\d{4}-\d\d-\d\d$/.test(c.awardedOn) && Number.isFinite(c.amountUsd) && c.amountUsd > 0 &&
    original(c.sourceUrl) && /(^|\.)usaspending\.gov$/.test(new URL(c.sourceUrl).hostname));
  if (contract) lines.push({
    title: 'USAspending, ' + contract.awardedOn,
    detail: contract.agency + ' contract for US$' + contract.amountUsd.toLocaleString('en-US') + '. Award value is separate from revenue.',
    url: original(contract.sourceUrl),
  });
  const item = news?.source === 'live' && news.feed
    .filter((story) => story.tickers.includes(symbol) && fromWeek(story.publishedAt, now) && original(story.sourceUrl)
      && sourceText(story.headline, 220) && sourceText(story.sourceName, 72))
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))[0];
  if (item) lines.push({
    title: sourceText(item.sourceName, 72)! + ', ' + new Date(item.publishedAt).toISOString().slice(0, 10) + ' UTC',
    detail: sourceText(item.headline, 220)!,
    url: original(item.sourceUrl),
  });
  return lines;
}

/** A slow table must not cost the reader their answer or the other sources. */
async function bounded<T>(read: () => Promise<T>): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([read(), new Promise<undefined>((resolve) => { timer = setTimeout(() => resolve(undefined), 1200); })]);
  } catch { return undefined; }
  finally { clearTimeout(timer); }
}

export async function addStoredResearch(entries: CompanyResearch[], now: Date): Promise<CompanyResearch[]> {
  if (!entries.length) return [];
  const [news, contracts, companies] = await Promise.all([
    bounded(getIntelligenceLive),
    bounded(async () => {
      const db = await createSupabaseServerClient();
      return db ? readNewContracts(db, now, 50) : undefined;
    }),
    Promise.all(entries.map(({ symbol }) => bounded(() => getTickerFundamentals(symbol)))),
  ]);
  return entries.map(({ symbol, lines }, index) => ({
    symbol, lines: [...lines, ...storedLines(symbol, now.getTime(), news, companies[index], contracts)],
  }));
}
