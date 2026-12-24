import { PageHeader } from '@/components/ScreenKitForms';
import { after } from 'next/server';
import { AppShell } from '@/components/AppShell';
import { Notice, SourceLine } from '@/components/ScreenKit';
import { TryAgain } from '@/components/TryAgain';
import { SecFundamentalsView } from '@/components/fundamentals/SecFundamentalsView';
import { getDashboardData } from '@/lib/data';
import { refreshCompanyValues } from '@/lib/sec/company-value';
import { readSecFundamentals } from '@/lib/sec/read';

export const metadata = { title: 'Company figures' };
/** Room to finish reading SEC after the page has answered. */
export const maxDuration = 60;

export default async function FundamentalsPage() {
  const [data, board] = await Promise.all([getDashboardData(), readSecFundamentals()]);
  if (board.pending) after(() => readSecFundamentals({ budgetMs: 40_000 }));
  else {
    // The board is up to date, so this visit's time goes to the whole live scan's share counts and year of profit.
    const scanned = data.generatedFrom === 'supabase' ? data.signals.filter((signal) => !signal.sample).map((signal) => ({ symbol: signal.symbol, price: signal.close })) : [];
    if (scanned.length) after(() => refreshCompanyValues(scanned));
  }
  const nothing = board.rows.every((row) => row.state === 'failed');

  // The industry is the scan list's; a name with none stored shows none.
  const industries = Object.fromEntries(
    (data.tickers ?? []).flatMap((ticker) => (ticker.industry && ticker.industry.trim().toLowerCase() !== 'unknown' ? [[ticker.symbol, ticker.industry.trim()]] : [])),
  );

  return (
    <AppShell data={data}>
      {nothing ? (
        // explore-fundamentals.html, "Could not load": one red notice, Try again, and nothing in its place.
        // A read kept from earlier would have given its rows, so there is none to show here.
        <div className="mx-auto max-w-xl space-y-[12px] pb-28 xl:pb-6">
          <PageHeader title="Company figures" sub="Could not load" />
          <Notice kind="trouble" headline="This page did not load." lines={['Nothing is shown rather than something out of date.']} />
          <TryAgain />
          <SourceLine words="Figures: SEC EDGAR, no earlier read kept" />
        </div>
      ) : (
        <SecFundamentalsView rows={board.rows} industries={industries} />
      )}
    </AppShell>
  );
}
