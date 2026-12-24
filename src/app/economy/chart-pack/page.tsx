import { localDayIso } from '@/lib/local-day';
import { AppShell } from '@/components/AppShell';
import { ChartPackView } from '@/components/economy/ChartPackView';
import { getDashboardData } from '@/lib/data';
import { getEconomyRead } from '@/lib/economy/live';

export const metadata = {
  title: 'RBA Chart Pack',
  description: "Lyra's own drawings of the charts in the RBA Chart Pack that official ABS and RBA figures support, each with its source.",
};

// Same contract as /economy: every fetch degrades to an honest gap, and a fresh release is picked up when the cache turns.
export const dynamic = 'force-dynamic';

export default async function ChartPackPage({ searchParams }: { searchParams: Promise<{ section?: string }> }) {
  const { section } = await searchParams;
  const [data, read] = await Promise.all([getDashboardData(), getEconomyRead({ charts: true, kept: true })]);
  return (
    <AppShell data={data}>
      <ChartPackView read={read} today={localDayIso(new Date())} section={section} />
    </AppShell>
  );
}
