import { AppShell } from '@/components/AppShell';
import { DividendsPanel } from '@/components/portfolio/DividendsPanel';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Portfolio' };

export default async function PortfolioPage() {
  const data = await getDashboardData();

  return (
    <AppShell data={data}>
      <PortfolioView data={data} />
      {data.unavailable ? null : <DividendsPanel data={data} />}
    </AppShell>
  );
}
