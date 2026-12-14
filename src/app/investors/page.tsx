import { AppShell } from '@/components/AppShell';
import { InvestorRadar } from '@/components/investors/InvestorRadar';
import { getDashboardData } from '@/lib/data';
import { getInvestorsLive } from '@/lib/investor-filings';
import { getSmallCapCompanies, getThemes } from '@/lib/world-radar';
import { pageTitleClass } from '@/lib/ui';

export const metadata = { title: 'Well-known investors' };

export default async function InvestorsPage() {
  const data = await getDashboardData();

  const investors = await getInvestorsLive();
  const themesBySlug = Object.fromEntries(
    getThemes().map((t) => [t.slug, { name: t.name, emoji: t.emoji }]),
  );
  const smallCapSymbols = getSmallCapCompanies().map((c) => c.symbol);

  return (
    <AppShell data={data}>
      <div className="space-y-3 pb-28 xl:pb-6">
        <section className="terminal-panel glass-hero rounded-panel p-3">
          <h1 className={pageTitleClass}>Well-known investors</h1>
          <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-ink-2">
            What tracked managers disclosed in the last 13F filing held in this record - new positions, adds, trims and exits across
            every tracked book, read from the SEC filings themselves where we have them. A move into a small name is flagged on the move when there is one, and the Small caps held tile counts
            them (it reads 0 when no tracked book holds a small cap this quarter).
          </p>
        </section>

        <InvestorRadar investors={investors} themesBySlug={themesBySlug} smallCapSymbols={smallCapSymbols} />

        <p className="text-[10px] text-ink-dim">
          Research only - not financial advice. Scores are deterministic research rankings, not recommendations.
        </p>
      </div>
    </AppShell>
  );
}
