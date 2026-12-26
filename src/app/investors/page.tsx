import { PageHeader } from '@/components/ScreenKitForms';
import { AppShell } from '@/components/AppShell';
import { InvestorRadar } from '@/components/investors/InvestorRadar';
import { getDashboardData } from '@/lib/data';
import { Notice } from '@/components/ScreenKit';
import { TryAgain } from '@/components/TryAgain';
import { groupsBySymbol } from '@/lib/group-names';
import { getInvestorsRead } from '@/lib/investor-filings';
import { retiredAmong } from '@/lib/retired-symbols';
import { tickerPageState } from '@/lib/scan-coverage';
import { getSmallCapCompanies, getThemeCompanies, getThemes } from '@/lib/world-radar';

export const metadata = { title: 'Well-known investors' };

const COUNT_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

export default async function InvestorsPage() {
  const data = await getDashboardData();

  const { investors, failed } = await getInvestorsRead();
  const themesBySlug = Object.fromEntries(
    getThemes().map((t) => [t.slug, { name: t.name, emoji: t.emoji }]),
  );
  const smallCapSymbols = getSmallCapCompanies().map((c) => c.symbol);
  // A filing writes "Applied Matls": the scan list's name is used where it has one, then the themes' own.
  const listed = new Set(investors.flatMap((inv) => inv.moves.map((move) => move.symbol)));
  const tickers = (data.tickers ?? []).filter((t) => listed.has(t.symbol));
  const companies: Record<string, string> = {};
  for (const { symbol, name } of getThemeCompanies()) if (listed.has(symbol)) companies[symbol] = name;
  for (const { symbol, companyName } of tickers) if (companyName && companyName !== symbol) companies[symbol] = companyName;
  // A row opens its stock's page only for a name the scan carries.
  const scanned = [...listed].filter((symbol) => symbol && tickerPageState(symbol, data) === 'scanned');
  const retired = await retiredAmong(scanned);
  const opens = scanned.filter((symbol) => !retired.has(symbol));

  return (
    <AppShell data={data}>
      <div className="space-y-3 pb-28 xl:pb-6">
        <PageHeader title="Well-known investors" sub={investors.length ? `What ${COUNT_WORDS[investors.length] ?? investors.length} managers last disclosed` : 'What managers last disclosed'} />
        {failed ? (
          <section aria-label="Data unavailable" className="space-y-3">
            <Notice kind="trouble" headline="Data unavailable" lines={['Lyra could not read the 13F filings.', 'Nothing is shown in its place.']} />
            <TryAgain />
          </section>
        ) : <InvestorRadar investors={investors} themesBySlug={themesBySlug} smallCapSymbols={smallCapSymbols} filingsConnected={data.mode !== 'solo'} companies={companies} opens={opens} groups={groupsBySymbol(tickers)} />}
      </div>
    </AppShell>
  );
}
