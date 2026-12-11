import { AppShell } from '@/components/AppShell';
import { StoredTables } from '@/components/data/StoredTables';
import { getDashboardData } from '@/lib/data';
import { getStoredTables } from '@/lib/stored-tables';
import { pageTitleClass } from '@/lib/ui';

export const metadata = { title: 'Stored data' };
export const dynamic = 'force-dynamic';

export default async function StoredDataPage() {
  const [data, tables] = await Promise.all([getDashboardData(), getStoredTables()]);
  return (
    <AppShell data={data}>
      <div className="space-y-3 pb-28 xl:pb-6">
        <section className="terminal-panel glass-hero rounded-panel p-3">
          <h1 className={pageTitleClass}>Stored data</h1>
          <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-ink-2">
            Four tables Lyra fills on a schedule and, until now, showed nowhere: market events, event risks, fundamentals snapshots and valuation figures. Each block says what it holds, where it came from and when it was last read.
          </p>
        </section>
        <StoredTables tables={tables} />
      </div>
    </AppShell>
  );
}
