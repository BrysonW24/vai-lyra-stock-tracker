import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { ProgressScreen } from '@/components/education/LearnProgressViews';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Your progress' };

/** Your progress (learn-progress-v3.html): what this device has learned, and what is next. */
export default async function ProgressPage() {
  const data = await getDashboardData();
  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-xl space-y-3 pb-28 xl:max-w-[1160px] xl:pb-6">
        <PageHeader title="Your progress" backHref="/education" />
        <ProgressScreen />
      </div>
    </AppShell>
  );
}
