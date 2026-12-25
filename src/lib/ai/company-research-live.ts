/** Optional sources for a company question: stored rows, and SEC's own accounts (kept for a day). No market or model calls here. */
import { readNewRows } from '@/components/tickers/read-new';
import { givesOrders, reportsFirst } from '@/lib/ai/news-lines';
import { asksSinceResults, sinceResultsLine } from '@/lib/ai/since-results';
import { getTickerFundamentals, type FundamentalsRead } from '@/lib/fundamentals-live';
import { readNewContracts, type NewContractList } from '@/lib/ingestion/new-contracts';
import { getIntelligenceLive, type IntelligenceDataset } from '@/lib/intelligence-live';
import { readCompanyNews, withCompanyNews } from '@/lib/news/company-news';
import { getInsiderFilingsKept, type InsiderFilingsRead } from '@/lib/emerging-winner/insider-filings';
import { getPriceContext } from '@/lib/price-context-live';
import { priceLines, type PriceContext } from '@/lib/price-context';
import { companyHealth, healthWords, type HealthResult } from '@/lib/sec/health';
import { readSecCompany, type FundamentalsRow } from '@/lib/sec/read';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { insiderLine } from '@/lib/ticker-more';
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

/**
 * "US$38 million" to stand beside "US$38,000,000". An answer that says an award the short way had its sentence cut
 * as an invented number, and the award went with it; the figure check only knows the forms it was sent. One
 * decimal, and "about" when that rounds. Null under a million, where the full figure is how it is said.
 */
export function usdInWords(amount: number): string | null {
  if (!Number.isFinite(amount) || amount < 1e6) return null;
  const billions = amount >= 999.95e6;
  const unit = billions ? 1e9 : 1e6;
  const short = Math.round((amount / unit) * 10) / 10;
  return (Math.round(short * unit) === Math.round(amount) ? '' : 'about ') + 'US$' + short + (billions ? ' billion' : ' million');
}

/** What the company page shows of the business itself, so Ask can answer from the same facts. */
export interface CompanyFacts {
  accounts?: FundamentalsRow | null;
  price?: PriceContext | null;
  insiders?: InsiderFilingsRead | null;
}

const ANSWER: Record<HealthResult, string> = { pass: 'yes', fail: 'no', unknown: 'not in the filing' };
/**
 * Why the health checks are missing, in the words the company page uses (`CompanyHealth`). Without this a read that was
 * late or failed looked to the model like a company with no accounts, and it said Lyra held none.
 */
export const NO_ACCOUNTS: Record<'none' | 'pending' | 'failed' | 'unclear', string> = {
  none: 'SEC has no recent US-dollar annual accounts for this company, so its health is not checked.',
  unclear: "The SEC's records do not point to one company for this ticker, so its health is not checked.",
  pending: 'Lyra was still reading them from SEC EDGAR when this was answered, so the health checks are missing, not empty.',
  failed: 'SEC EDGAR did not answer just now, so the health checks are missing, not empty.',
};
/** "In the last 90 days" is counted from the read, so an old read is left out. */
const INSIDER_DAYS = 14;

export function companyLines(symbol: string, now: number, { accounts, price, insiders }: CompanyFacts): ResearchLine[] {
  const lines: ResearchLine[] = [];
  if (accounts && accounts.symbol === symbol && accounts.state !== 'ok') {
    lines.push({ title: 'SEC annual accounts', detail: NO_ACCOUNTS[accounts.state] });
  }
  if (accounts?.state === 'ok' && accounts.symbol === symbol) {
    const health = companyHealth(accounts.figures);
    lines.push({
      title: 'SEC annual accounts, year to ' + accounts.figures.periodEnd,
      detail: healthWords(health) + '.',
      more: health.checks.map((check) => check.name + ': ' + ANSWER[check.result] + '.'),
      ...(accounts.cik ? { url: 'https://www.sec.gov/edgar/browse/?CIK=' + accounts.cik } : {}),
    });
  }
  if (price) {
    const [detail, ...more] = priceLines(price);
    // Where this name's own figures came from and the day they were stored, as every other line says of itself.
    const from = [sourceText(price.source, 60), price.asOf && /^\d{4}-\d\d-\d\d$/.test(price.asOf) ? price.asOf : null].filter(Boolean).join(', ');
    lines.push({ title: 'Price against other scanned names' + (from ? ', ' + from : ''), detail: detail!, more });
  }
  if (insiders?.status === 'available') {
    const age = now - Date.parse(insiders.predictedAt);
    if (age >= 0 && age <= INSIDER_DAYS * DAY) {
      // The newest filing that carries a trade, so the count can be checked at SEC. The company page lists every one.
      const newest = [...insiders.filings].sort((a, b) => b.filed.localeCompare(a.filed)).find((filing) => filing.transactions.length > 0);
      const url = original(newest?.url);
      lines.push({ title: 'SEC insider filings, read ' + new Date(insiders.predictedAt).toISOString().slice(0, 10), detail: insiderLine(insiders) + '.', ...(url ? { url } : {}) });
    }
  }
  return lines;
}

export function storedLines(symbol: string, now: number, news?: Pick<IntelligenceDataset, 'source' | 'feed'>, company?: FundamentalsRead, awards?: NewContractList): ResearchLine[] {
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
  const words = contract ? usdInWords(contract.amountUsd) : null;
  if (contract) lines.push({
    title: 'USAspending, ' + contract.awardedOn,
    detail: contract.agency + ' contract for US$' + contract.amountUsd.toLocaleString('en-US') + (words ? ' (' + words + ')' : '') + '. Award value is separate from revenue.',
    url: original(contract.sourceUrl),
  });
  const item = news?.source === 'live' && news.feed
    .filter((story) => story.tickers.includes(symbol) && fromWeek(story.publishedAt, now) && original(story.sourceUrl)
      && sourceText(story.headline, 220) && sourceText(story.sourceName, 72) && !givesOrders(story.headline))
    .sort(reportsFirst)[0];
  if (item) lines.push({
    title: sourceText(item.sourceName, 72)! + ', ' + new Date(item.publishedAt).toISOString().slice(0, 10) + ' UTC',
    detail: sourceText(item.headline, 220)!,
    url: original(item.sourceUrl),
  });
  return lines;
}

/** A slow table must not cost the reader their answer or the other sources. `late` is what a read that ran out of time gives. */
async function bounded<T, L = undefined>(read: () => Promise<T>, late?: L): Promise<T | L | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([read(), new Promise<L | undefined>((resolve) => { timer = setTimeout(() => resolve(late), 1200); })]);
  } catch { return undefined; }
  finally { clearTimeout(timer); }
}

export async function addStoredResearch(entries: CompanyResearch[], now: Date, question = ''): Promise<CompanyResearch[]> {
  if (!entries.length) return [];
  const sinceResults = asksSinceResults(question);
  const [shared, own, contracts, companies, facts, dated] = await Promise.all([
    bounded(getIntelligenceLive),
    // The shared read holds only the newest stories of every company, so a quieter one is read by its own name too.
    Promise.all(entries.map(({ symbol }) => bounded(() => readCompanyNews(symbol)))),
    bounded(async () => {
      const db = await createSupabaseServerClient();
      return db ? readNewContracts(db, now, 50) : undefined;
    }),
    Promise.all(entries.map(({ symbol }) => bounded(() => getTickerFundamentals(symbol)))),
    Promise.all(entries.map(async ({ symbol }): Promise<CompanyFacts> => {
      // A first read of a company's accounts can take longer than an answer may wait: it is kept for the next one.
      // Not back in time, or a read that broke, is said as such. A name Lyra does not scan comes back null at once and gets no line.
      const missing = (state: 'pending' | 'failed'): FundamentalsRow => ({ symbol, name: symbol, state });
      const readAccounts = async () => { try { return await readSecCompany(symbol); } catch { return missing('failed'); } };
      const [accounts, price, insiders] = await Promise.all([
        bounded(readAccounts, missing('pending')), bounded(() => getPriceContext(symbol)), bounded(() => getInsiderFilingsKept(symbol)),
      ]);
      return { accounts, price, insiders };
    })),
    // The rows its page shows under What is new, read only when the question is about them.
    Promise.all(entries.map(({ symbol }) => (sinceResults ? bounded(() => readNewRows(symbol)) : undefined))),
  ]);
  const newsOf = (symbol: string, index: number) => {
    const { news: feed, newsSource: source } = withCompanyNews(symbol, shared ?? null, own[index] ?? null);
    return { feed, source };
  };
  return entries.map(({ symbol, lines }, index) => ({
    symbol, lines: [...(sinceResults ? [sinceResultsLine(dated[index])] : []), ...lines, ...companyLines(symbol, now.getTime(), facts[index]!), ...storedLines(symbol, now.getTime(), newsOf(symbol, index), companies[index], contracts)],
  }));
}
