import { AppShell } from '@/components/AppShell';
import { PageHeading } from '@/components/PageHeading';
import { FilingsView } from '@/components/filings/FilingsView';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Filings & Evidence' };

export default async function FilingsPage() {
  const data = await getDashboardData();

  return (
    <AppShell data={data}>
      <PageHeading>Filings &amp; Evidence</PageHeading>
      <div className="space-y-3 pb-28 xl:pb-6">
        <FilingsView />
      </div>
    </AppShell>
  );
}
