import { PageHeader } from '@/components/ScreenKitForms';
import { AppShell } from '@/components/AppShell';
import { StoredDataView } from '@/components/data/StoredDataView';
import { getDashboardData } from '@/lib/data';
import { getStoredTables } from '@/lib/stored-tables';

export const metadata = { title: 'Stored data' };
export const dynamic = 'force-dynamic';

export default async function StoredDataPage() {
  const [data, tables] = await Promise.all([getDashboardData(), getStoredTables()]);
  return (
    <AppShell data={data}>
      <div className="space-y-3 pb-28 xl:pb-6">
        <PageHeader title="Stored data" sub="What Lyra keeps, and how fresh" />
        <StoredDataView tables={tables} />
      </div>
    </AppShell>
  );
}
