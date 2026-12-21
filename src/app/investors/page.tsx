import { PageHeader } from '@/components/ScreenKitForms';
import { AppShell } from '@/components/AppShell';
import { InvestorRadar } from '@/components/investors/InvestorRadar';
import { getDashboardData } from '@/lib/data';
import { DataUnavailable } from '@/components/DataUnavailable';
import { groupsBySymbol } from '@/lib/group-names';
import { getInvestorsRead } from '@/lib/investor-filings';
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

  return (
    <AppShell data={data}>
      <div className="space-y-3 pb-28 xl:pb-6">
        <PageHeader title="Well-known investors" sub={investors.length ? `What ${COUNT_WORDS[investors.length] ?? investors.length} managers last disclosed` : 'What managers last disclosed'} />
        {failed ? <DataUnavailable what="the investor filings" /> : <InvestorRadar investors={investors} themesBySlug={themesBySlug} smallCapSymbols={smallCapSymbols} filingsConnected={data.mode !== 'solo'} companies={companies} groups={groupsBySymbol(tickers)} />}
      </div>
    </AppShell>
  );
}
