import { bookFor } from '@/lib/updates/book';
import { after } from 'next/server';
import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { FilingsView } from '@/components/filings/FilingsView';
import { readWords } from '@/components/filings/filings-words';
import { getDashboardData } from '@/lib/data';
import { groupsBySymbol } from '@/lib/group-names';
import { DEFAULT_DAY_ZONE } from '@/lib/local-day';
import { savedZone } from '@/lib/local-day-server';
import { readSecFilings } from '@/lib/sec/filings-live';
import { accessionFromUrl, readSummarisedAccessions } from '@/lib/sec/filing-summaries';

export const metadata = { title: 'Company filings' };
/** Room to finish reading SEC after the page has answered. */
export const maxDuration = 60;

/** explore-filings.html: what the scanned companies filed with SEC in the last 30 days. */
export default async function FilingsPage() {
  const [data, live, saved] = await Promise.all([getDashboardData(), readSecFilings({ budgetMs: 4_000 }), savedZone()]);
  if (live.pending) {
    try {
      after(() => readSecFilings({ budgetMs: 40_000 }));
    } catch {
      // Outside a request (a render in a test) there is no "after": the next view reads the rest.
    }
  }

  // Which listed filings have a stored summary. Any failure reads as none: every row then opens SEC EDGAR.
  const summarised = await readSummarisedAccessions(live.rows.map((row) => accessionFromUrl(row.url) ?? ''));
  // The time of the read, worded here in the reader's own zone so the server and the phone agree.
  const read = live.readAt ? readWords(live.readAt, saved ?? DEFAULT_DAY_ZONE) : '';

  return (
    <AppShell data={data}>
      <div className="mb-[12px]">
        <PageHeader title="Company filings" sub={live.unavailable ? 'Could not load' : 'From the companies Lyra scans'} backFallback="/" />
      </div>
      <div className="mx-auto max-w-3xl pb-28 xl:pb-6">
        <FilingsView
          live={live}
          book={bookFor(data)}
          summarised={[...summarised]}
          groups={groupsBySymbol(data.tickers ?? [])}
          read={read || undefined}
        />
      </div>
    </AppShell>
  );
}
