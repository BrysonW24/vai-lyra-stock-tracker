import { tradingCurrency } from '@/lib/fx';
import { CompanyCard, CompanyUnread } from './CompanyCard';
import { WhoRunsItCard } from './WhoRunsItCard';
import { readBigInvestors } from './read-big-investors';
import { readCompany } from './read-company';

const TITLE = 'Who runs it';

/** What the card's place shows while the facts are read (ticker-v3.html, frame 5). */
export function WhoRunsItLoading() {
  return (
    <CompanyCard title={TITLE} busy>
      <span aria-hidden className="block h-[56px] w-[56px] rounded-full bg-well" />
      <span aria-hidden className="block h-[12px] w-full rounded-control bg-well" />
    </CompanyCard>
  );
}

/**
 * The chief executive, twelve months of insiders buying and selling, and the big investors that hold the company, from
 * what is stored. US filings only, so an ASX name has no card, as drawn. Nor has a US company with none of the three.
 * A failed read says so.
 */
export async function WhoRunsIt({ symbol, companyName }: { symbol: string; companyName: string }) {
  if (tradingCurrency(symbol) === 'AUD') return null;
  const [{ facts, unread }, big] = await Promise.all([readCompany(symbol), readBigInvestors(symbol)]);
  if (unread === 'all') return <CompanyUnread title={TITLE} message="Who runs this company did not load." />;
  if (!facts.runs && !facts.insiders && big.rows.length === 0 && !big.failed) return null;
  return <WhoRunsItCard companyName={companyName} runs={facts.runs} insiders={facts.insiders} big={big} />;
}
