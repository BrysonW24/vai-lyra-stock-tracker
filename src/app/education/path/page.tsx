import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { LearningPath } from '@/components/education/LearningPath';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Your learning path' };

/**
 * Your learning path: the three levels, each level's topics and the beginner walkthrough. It sat on
 * Learn until Learn took learn-home.html's shape; it opens from the Level row on Your progress, where
 * learn-progress.html puts the level choice, so nothing it held is lost.
 */
export default async function LearningPathPage() {
  const data = await getDashboardData();
  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-xl space-y-3 pb-28 xl:pb-6">
        <PageHeader title="Your learning path" backHref="/education/progress" />
        <LearningPath titled={false} />
      </div>
    </AppShell>
  );
}
