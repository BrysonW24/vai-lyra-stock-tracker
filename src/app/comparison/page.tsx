import { AppShell } from '@/components/AppShell';
import { PageHeading } from '@/components/PageHeading';
import { ComparisonLab } from '@/components/comparison/ComparisonLab';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Compare names' };

export default async function ComparisonPage() {
  const data = await getDashboardData();

  return (
    <AppShell data={data}>
      <PageHeading>Compare names</PageHeading>
      <ComparisonLab data={data} />
    </AppShell>
  );
}
