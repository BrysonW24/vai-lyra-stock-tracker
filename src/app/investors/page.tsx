import { PageHeader } from '@/components/ScreenKitForms';
import { AppShell } from '@/components/AppShell';
import { InvestorRadar } from '@/components/investors/InvestorRadar';
import { getDashboardData } from '@/lib/data';
import { DataUnavailable } from '@/components/DataUnavailable';
import { getInvestorsRead } from '@/lib/investor-filings';
import { getSmallCapCompanies, getThemes } from '@/lib/world-radar';

export const metadata = { title: 'Well-known investors' };

export default async function InvestorsPage() {
  const data = await getDashboardData();

  const { investors, failed } = await getInvestorsRead();
  const themesBySlug = Object.fromEntries(
    getThemes().map((t) => [t.slug, { name: t.name, emoji: t.emoji }]),
  );
  const smallCapSymbols = getSmallCapCompanies().map((c) => c.symbol);

  return (
    <AppShell data={data}>
      <div className="space-y-3 pb-28 xl:pb-6">
        <PageHeader title="Well-known investors" sub="What managers disclosed in their latest 13F filings." />
        <p className="text-sub text-ink-2">
          <strong>Small caps held</strong> counts reported positions, so it reads 0 when no tracked book holds a small cap this quarter.
        </p>
        {failed ? <DataUnavailable what="the investor filings" /> : <InvestorRadar investors={investors} themesBySlug={themesBySlug} smallCapSymbols={smallCapSymbols} filingsConnected={data.mode !== 'solo'} />}

        <p className="text-xs text-ink-3">
          Research only - not financial advice. Scores are deterministic research rankings, not recommendations.
        </p>
      </div>
    </AppShell>
  );
}
