import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { EducationHub } from '@/components/education/EducationHub';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'All topics' };

/** All topics (learn-topic-v3.html): every reference topic, filtered by category, each opening its own page. */
export default async function TopicsPage() {
  const data = await getDashboardData();
  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-xl space-y-3 pb-28 xl:pb-6">
        <PageHeader title="All topics" sub="One idea, one screen" backHref="/education" />
        <EducationHub />
      </div>
    </AppShell>
  );
}
