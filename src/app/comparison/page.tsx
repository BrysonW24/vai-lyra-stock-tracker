import { AppShell } from '@/components/AppShell';
import { Notice, SourceLine } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { TryAgain } from '@/components/TryAgain';
import { ComparisonLab } from '@/components/comparison/ComparisonLab';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Compare names' };

export default async function ComparisonPage() {
  const data = await getDashboardData();

  return (
    <AppShell data={data}>
      {/* explore-comparison.html: one reading column, so the table stays close to its names at 1280. */}
      <div className="mx-auto max-w-3xl space-y-[12px] pb-28 xl:pb-6">
        <PageHeader title="Compare names" sub={data.unavailable ? 'Could not load' : 'Up to six names, side by side'} />
        {data.unavailable ? (
          // The render's third frame: one red notice, Try again, and no field to search a scan that was not read.
          <>
            <Notice kind="trouble" headline="This page did not load." lines={['Nothing is shown rather than something out of date.']} />
            <TryAgain />
            <SourceLine words="From the latest scan only" />
          </>
        ) : (
          <ComparisonLab data={data} />
        )}
      </div>
    </AppShell>
  );
}
