import { AppShell } from '@/components/AppShell';
import { Tag } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { MarketStoryCard } from '@/components/market-story/MarketStoryCard';
import { getDashboardData } from '@/lib/data';
import { sessionLine } from '@/lib/market-story/load';

export const metadata = {
  title: 'Today in the market',
  description: 'One short account of the day, every line a stored fact with its source, a link back to it and the time it was read.',
};

export const dynamic = 'force-dynamic';

export default async function StoryPage() {
  const data = await getDashboardData();
  return (
    <AppShell data={data}>
      {/* As market-story.html: back to Home, the title, the session it tells, and the Sample mark on sample data. */}
      <div className="mb-3">
        <PageHeader title="Today in the market" sub={sessionLine(new Date())} backHref="/" mark={data.mode === 'demo' ? <Tag kind="caution">Sample</Tag> : undefined} />
      </div>
      <MarketStoryCard full />
    </AppShell>
  );
}
