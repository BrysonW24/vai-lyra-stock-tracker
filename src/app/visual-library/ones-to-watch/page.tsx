import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { SimpleSetups } from '@/components/simple/SimpleSetups';
import { getDashboardData } from '@/lib/data';
import { ONES_TO_WATCH_LINES, ONES_TO_WATCH_SOURCED, onesToWatchExample } from '@/lib/ones-to-watch-example';

export const metadata = { title: 'Visual library: Ones to watch' };

/**
 * Home's own card, drawn with made-up names so a browser can measure it (tests/e2e/ones-to-watch-fit.e2e.ts).
 * On Home it depends on the day's prices, so a run may draw no name at all. Nothing links here from a reader's screen.
 */
export default async function VisualLibraryOnesToWatchPage() {
  return (
    <AppShell data={await getDashboardData()}>
      <div className="grid min-w-0 grid-cols-1 gap-[12px] pb-28 xl:pb-6">
        <PageHeader title="Ones to watch" sub="Made-up names and figures, for measuring" backHref="/visual-library" />
        <SimpleSetups data={onesToWatchExample} lines={ONES_TO_WATCH_LINES} sourced={ONES_TO_WATCH_SOURCED} />
      </div>
    </AppShell>
  );
}
