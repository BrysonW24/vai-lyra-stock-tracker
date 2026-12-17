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
      <div className="mb-3"><PageHeader title="Insiders and expansion" sub="Trades reported to the SEC" /></div>
      <div className="space-y-3 pb-28 xl:pb-6">
        <CapitalFlowsView feed={feed} />
      </div>
    </AppShell>
  );
}
