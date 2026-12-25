import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { HomeFootLink } from '@/components/simple/SimpleHome';
import { SimpleSetups } from '@/components/simple/SimpleSetups';
import { getDashboardData } from '@/lib/data';
import { ONES_TO_WATCH_LINES, ONES_TO_WATCH_SOURCED, onesToWatchExample } from '@/lib/ones-to-watch-example';

export const metadata = { title: 'Visual library: Ones to watch' };

/**
 * Home's own card over Home's own foot line, drawn with made-up names so a browser can measure them
 * (tests/e2e/ones-to-watch-fit.e2e.ts).
 * On Home it depends on the day's prices, so a run may draw no name at all. Nothing links here from a reader's screen.
 */
export default async function VisualLibraryOnesToWatchPage() {
  return (
    <AppShell data={await getDashboardData()}>
      <div className="grid min-w-0 grid-cols-1 gap-[12px] pb-28 xl:pb-6">
        <PageHeader title="Ones to watch" sub="Made-up names and figures, for measuring" backHref="/visual-library" />
        {/* Named as Home names it, which is how the foot line knows the card is there. */}
        <div data-widget="setups">
          <SimpleSetups data={onesToWatchExample} lines={ONES_TO_WATCH_LINES} sourced={ONES_TO_WATCH_SOURCED} />
        </div>
        <HomeFootLink data={onesToWatchExample} also={['Filings: SEC', 'Contracts: USAspending']} />
      </div>
    </AppShell>
  );
}
