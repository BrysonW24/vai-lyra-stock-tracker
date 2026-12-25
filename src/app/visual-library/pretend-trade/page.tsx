import { AppShell } from '@/components/AppShell';
import { TryWithPretendMoney } from '@/components/practice/TryWithPretendMoney';
import { PageHeader } from '@/components/ScreenKitForms';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Visual library: Try it with pretend money' };

/**
 * The two-tap pretend trade for a made-up company, so a browser can measure it (tests/e2e/pretend-trade.e2e.ts). On
 * Plan a trade it needs a price from the day's scan, so a run may not draw it at all. Pressed by hand here it says
 * Lyra has no scan for the name, or asks for a sign-in. Nothing links here from a reader's screen.
 */
export default async function VisualLibraryPretendTradePage() {
  return (
    <AppShell data={await getDashboardData()}>
      <div className="grid min-w-0 grid-cols-1 gap-[12px] pb-28 xl:pb-6">
        <PageHeader title="Try it with pretend money" sub="A made-up company, for measuring" backHref="/visual-library" />
        <section aria-label="From a stock">
          <TryWithPretendMoney symbol="NWR" cameFrom="stock_page" />
        </section>
        <section aria-label="From a plan">
          <TryWithPretendMoney symbol="NWR" cameFrom="plan" plan={{ shares: 7, stop: 77.4, target: 98 }} />
        </section>
      </div>
    </AppShell>
  );
}
