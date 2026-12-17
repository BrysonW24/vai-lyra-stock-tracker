import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { ComparisonLab } from '@/components/comparison/ComparisonLab';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Compare names' };

export default async function ComparisonPage() {
  const data = await getDashboardData();

  return (
    <AppShell data={data}>
      <div className="mb-3"><PageHeader title="Compare names" sub="Compare up to six stocks side by side." /></div>
      <ComparisonLab data={data} />
    </AppShell>
  );
}
