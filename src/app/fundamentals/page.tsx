import { PageHeader } from '@/components/ScreenKitForms';
import { after } from 'next/server';
import { AppShell } from '@/components/AppShell';
import { Action, Notice } from '@/components/ScreenKit';
import { SecFundamentalsView } from '@/components/fundamentals/SecFundamentalsView';
import { getDashboardData } from '@/lib/data';
import { readSecFundamentals } from '@/lib/sec/read';

export const metadata = { title: 'Company figures' };
/** Room to finish reading SEC after the page has answered. */
export const maxDuration = 60;

export default async function FundamentalsPage() {
  const [data, board] = await Promise.all([getDashboardData(), readSecFundamentals()]);
  if (board.pending) after(() => readSecFundamentals({ budgetMs: 40_000 }));
  const nothing = board.rows.every((row) => row.state === 'failed');

  return <AppShell data={data}>{nothing ? <div className="space-y-3">
    <PageHeader title="Company figures" sub="Latest annual figures, as filed" />
    <Notice kind="trouble" headline="This page did not load." lines={['Data unavailable', 'Nothing is shown rather than something out of date.']} />
    <form action="/fundamentals" method="get"><Action quiet wide type="submit">Try again</Action></form>
  </div> : <SecFundamentalsView rows={board.rows} />}</AppShell>;
}
