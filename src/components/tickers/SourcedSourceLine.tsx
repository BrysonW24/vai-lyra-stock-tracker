import { tradingCurrency } from '@/lib/fx';
import { PriceSourceLine } from '@/components/tickers/PriceSourceLine';
import { readMoneyOnce } from '@/components/tickers/MoneyOnPage';
import { readBigInvestors } from '@/components/tickers/read-big-investors';
import { readCompany } from '@/components/tickers/read-company';
import { readNewRows, readRowsWithResults, resultsMayCome } from '@/components/tickers/read-new';
import type { PriceTime } from '@/lib/ticker-screen';
import { sourcesOf } from '@/components/tickers/what-is-new';
import { isCounted, NEWS_IS_A_COUNT, newsAgainstUsual, newsSource } from '@/lib/news/against-usual';
import { readCompanyDays } from '@/lib/news/read-against-usual';

const FILINGS = 'Filings: SEC';

/**
 * The source line with the sources of the cards above it, once their reads are back: What is new's rows, the sentence
 * on what the company does, who runs it, where it sits, and its accounts. Each is the card's own read, so nothing is asked for twice.
 * Those are US filings, so none is read for any other name. Where the results row joins What is new late, the rows
 * are read as the card will show them, so the row's source is named with it.
 */
export async function SourcedSourceLine({ symbol, readAt, at, scored }: { symbol: string } & PriceTime) {
  const [rows, company, money, held] = await Promise.all([resultsMayCome(symbol).then((late) => (late ? readRowsWithResults(symbol) : readNewRows(symbol))), tradingCurrency(symbol) === 'USD' ? readCompany(symbol).catch(() => null) : null, readMoneyOnce(symbol), readBigInvestors(symbol)]);
  const also = held.rows.length > 0 ? [...new Set([FILINGS, ...sourcesOf(rows)])] : sourcesOf(rows);
  const facts = company?.facts;
  const filed = Boolean(facts?.does?.filed || facts?.runs || facts?.sits || facts?.insiders) || money?.state === 'ok';
  // The count's own source and what it is, when the card above shows one.
  const news = await newsLine(symbol);
  return <PriceSourceLine readAt={readAt} at={at} scored={scored} also={[...(filed && !also.includes(FILINGS) ? [FILINGS, ...also] : also), ...news]} />;
}

/** "News: CISA, week to Thu 24 Dec" and that it is a count, for a name whose week was counted; nothing otherwise. */
async function newsLine(symbol: string): Promise<string[]> {
  if (!isCounted(symbol)) return [];
  const days = await readCompanyDays();
  if (days === 'none' || days === 'unread') return [];
  const source = newsSource(newsAgainstUsual(symbol, days.rows, days.today));
  return source ? [source, NEWS_IS_A_COUNT] : [];
}
