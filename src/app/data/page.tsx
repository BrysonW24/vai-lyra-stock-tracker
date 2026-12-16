import { PageHeader } from '@/components/ScreenKitForms';
import { AppShell } from '@/components/AppShell';
import { StoredTables } from '@/components/data/StoredTables';
import { getDashboardData } from '@/lib/data';
import { getStoredTables } from '@/lib/stored-tables';

export const metadata = { title: 'Stored data' };
export const dynamic = 'force-dynamic';

export default async function StoredDataPage() {
  const [data, tables] = await Promise.all([getDashboardData(), getStoredTables()]);
  return (
    <AppShell data={data}>
      <div className="space-y-3 pb-28 xl:pb-6">
        <PageHeader title="Stored data" sub="What Lyra keeps and when each source was read." />
        <StoredTables tables={tables} />
      </div>
    </AppShell>
  );
}
