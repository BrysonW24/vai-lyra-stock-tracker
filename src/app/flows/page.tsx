import { readInsiderFeed } from '@/lib/emerging-winner/flow';
import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { CapitalFlowsView } from '@/components/flows/CapitalFlowsView';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Insiders and expansion' };

export default async function FlowsPage() {
  const [data, feed] = await Promise.all([getDashboardData(), readInsiderFeed()]);

  return (
    <AppShell data={data}>
      {/* explore-flows.html: one reading column at 1280. */}
      <div className="mx-auto max-w-3xl space-y-[12px] pb-28 xl:pb-6">
        <PageHeader title="Insiders and expansion" sub="Trades reported to the SEC" />
        <CapitalFlowsView
          feed={feed}
          companies={Object.fromEntries(data.signals.map((s) => [s.symbol, s.companyName]))}
          industries={Object.fromEntries(data.tickers.filter((t) => t.industry).map((t) => [t.symbol, t.industry]))}
        />
      </div>
    </AppShell>
  );
}
