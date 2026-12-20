import { AppShell } from '@/components/AppShell';
import { EconomyReading } from '@/components/economy/EconomyReading';
import { getDashboardData } from '@/lib/data';

export const metadata = {
  title: 'How to read these figures',
  description: "How to read Australia's growth, living standards, jobs and inflation figures, and the fixed rules behind each of Lyra's verdicts.",
};

export default async function EconomyReadingPage() {
  const data = await getDashboardData();
  return (
    <AppShell data={data}>
      <EconomyReading />
    </AppShell>
  );
}
