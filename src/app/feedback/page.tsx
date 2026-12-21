import { AppShell } from '@/components/AppShell';
import { YourFeedbackView } from '@/components/feedback/YourFeedbackView';
import { getDashboardData } from '@/lib/data';
import { issuesAreOn } from '@/lib/feedback';

export const metadata = { title: 'Your feedback' };

/** Public, because feedback needs no account: someone with none sees the list this browser kept. */
export default async function YourFeedbackPage() {
  const data = await getDashboardData();
  return (
    <AppShell data={data} publicPage>
      <div className="pb-28 xl:pb-6">
        <YourFeedbackView issuesOn={issuesAreOn()} />
      </div>
    </AppShell>
  );
}
