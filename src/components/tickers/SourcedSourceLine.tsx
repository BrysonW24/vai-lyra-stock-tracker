import { PriceSourceLine } from '@/components/tickers/PriceSourceLine';
import { readMoneyOnce } from '@/components/tickers/MoneyOnPage';
import { readCompany } from '@/components/tickers/read-company';
import { readNewRows } from '@/components/tickers/read-new';
import { sourcesOf } from '@/components/tickers/what-is-new';

const FILINGS = 'Filings: SEC';

/**
 * The source line with the sources of the cards above it, once their reads are back: What is new's rows, the sentence
 * on what the company does, and its accounts. Each is the card's own read, so nothing is asked for twice.
 */
export async function SourcedSourceLine({ symbol, readAt }: { symbol: string; readAt: string | null }) {
  const [rows, company, money] = await Promise.all([readNewRows(symbol), readCompany(symbol).catch(() => null), readMoneyOnce(symbol)]);
  const also = sourcesOf(rows);
  const filed = Boolean(company?.facts.does) || money?.state === 'ok';
  return <PriceSourceLine readAt={readAt} also={filed && !also.includes(FILINGS) ? [FILINGS, ...also] : also} />;
}
