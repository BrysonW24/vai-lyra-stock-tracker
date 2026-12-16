import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { MarketStoryCard } from '@/components/market-story/MarketStoryCard';
import { getDashboardData } from '@/lib/data';

export const metadata = {
  title: 'Today in the market',
  description: 'One short account of the day, every line a stored fact with its source, a link back to it and the time it was read.',
};

export const dynamic = 'force-dynamic';

export default async function StoryPage() {
  const data = await getDashboardData();
  return (
    <AppShell data={data}>
      <div className="mb-3"><PageHeader title="Today in the market" /></div>
      <MarketStoryCard full />
    </AppShell>
  );
}
