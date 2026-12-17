import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { ComparisonLab } from '@/components/comparison/ComparisonLab';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Compare names' };

export default async function ComparisonPage() {
  const data = await getDashboardData();

  return (
    <AppShell data={data}>
      {/* explore-comparison.html: one reading column, so the table stays close to its names at 1280. */}
      <div className="mx-auto max-w-3xl space-y-[12px] pb-28 xl:pb-6">
        <PageHeader title="Compare names" sub="Up to six names, side by side." />
        <ComparisonLab data={data} />
      </div>
    </AppShell>
  );
}
