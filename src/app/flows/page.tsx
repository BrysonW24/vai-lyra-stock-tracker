import { readInsiderFeed } from '@/lib/emerging-winner/flow';
import { readWords } from '@/components/filings/filings-words';
import { DEFAULT_DAY_ZONE } from '@/lib/local-day';
import { savedZone } from '@/lib/local-day-server';
import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { CapitalFlowsView } from '@/components/flows/CapitalFlowsView';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Insiders and expansion' };

export default async function FlowsPage() {
  const [data, feed, saved] = await Promise.all([getDashboardData(), readInsiderFeed(), savedZone()]);

  return (
    <AppShell data={data}>
      {/* explore-flows.html: one reading column at 1280. */}
      <div className="mx-auto max-w-3xl space-y-[12px] pb-28 xl:pb-6">
        <PageHeader title="Insiders and expansion" sub={feed.status === 'unavailable' ? 'Could not load' : 'Who is buying, and who is building'} />
        <CapitalFlowsView
          feed={feed}
          // The scan time, worded here in the reader's own zone so the server and the phone agree.
          read={feed.status === 'ready' ? readWords(feed.scanned, saved ?? DEFAULT_DAY_ZONE) : ''}
          companies={Object.fromEntries(data.signals.map((s) => [s.symbol, s.companyName]))}
          industries={Object.fromEntries(data.tickers.filter((t) => t.industry).map((t) => [t.symbol, t.industry]))}
        />
      </div>
    </AppShell>
  );
}
