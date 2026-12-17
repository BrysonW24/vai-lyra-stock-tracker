import { bookFor } from '@/lib/updates/book';
import { after } from 'next/server';
import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { FilingsView } from '@/components/filings/FilingsView';
import { getDashboardData } from '@/lib/data';
import { readSecFilings } from '@/lib/sec/filings-live';

export const metadata = { title: 'Company filings' };
/** Room to finish reading SEC after the page has answered. */
export const maxDuration = 60;

export default async function FilingsPage() {
  const [data, live] = await Promise.all([getDashboardData(), readSecFilings({ budgetMs: 4_000 })]);
  if (live.pending) {
    try {
      after(() => readSecFilings({ budgetMs: 40_000 }));
    } catch {
      // Outside a request (a render in a test) there is no "after": the next view reads the rest.
    }
  }

  return (
    <AppShell data={data}>
      <div className="mb-3"><PageHeader title="Company filings" sub="From the companies Lyra scans" /></div>
      <div className="mx-auto max-w-3xl space-y-3 pb-28 xl:pb-6">
        <FilingsView live={live} book={bookFor(data)} />
      </div>
    </AppShell>
  );
}
