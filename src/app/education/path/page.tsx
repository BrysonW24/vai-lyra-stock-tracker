import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { LearningPath } from '@/components/education/LearningPath';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Your learning path' };

/**
 * Your learning path (learn-path-v3.html): the three levels, the next step, the whole path and the beginner walkthrough. It sat on
 * Guides until Guides took learn-home.html's shape; it opens from the Level row on Your progress, where
 * learn-progress.html puts the level choice, so nothing it held is lost. Home's beginner link lands
 * here too (/education?track=beginner), with the walkthrough open. Back goes where the reader came
 * from, Home or Your progress, and to Your progress when the page was opened on its own.
 */
export default async function LearningPathPage() {
  const data = await getDashboardData();
  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-xl space-y-3 pb-28 xl:pb-6">
        <PageHeader title="Your learning path" backFallback="/education/progress" />
        <LearningPath />
      </div>
    </AppShell>
  );
}
