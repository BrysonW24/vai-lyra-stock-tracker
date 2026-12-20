import { PageHeader } from '@/components/ScreenKitForms';
import { AppShell } from '@/components/AppShell';
import { WhereYourDataLives } from '@/components/data/WhereYourDataLives';
import { StoredDataView } from '@/components/data/StoredDataView';
import { getDashboardData } from '@/lib/data';
import { getStoredTables } from '@/lib/stored-tables';
import { savedZone } from '@/lib/local-day-server';

export const metadata = { title: 'Stored data' };
export const dynamic = 'force-dynamic';

export default async function StoredDataPage() {
  const [data, tables, zone] = await Promise.all([getDashboardData(), getStoredTables(), savedZone()]);
  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-3xl space-y-3 pb-28 xl:pb-6">
        <PageHeader title="Stored data" sub="What Lyra keeps, and how fresh" />
        <WhereYourDataLives solo={data.mode !== 'supabase'} />
        <StoredDataView tables={tables} zone={zone} />
      </div>
    </AppShell>
  );
}
