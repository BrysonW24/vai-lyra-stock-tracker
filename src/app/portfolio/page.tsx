import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { DividendsPanel } from '@/components/portfolio/DividendsPanel';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Portfolio holdings' };

export default async function PortfolioPage() {
  const data = await getDashboardData();

  return (
    <AppShell data={data}>
      <Link
        href="/holdings"
        className="mb-2 flex min-h-[44px] items-center justify-center rounded-cell border border-line-strong bg-panel text-sm font-semibold text-accent xl:hidden"
      >
        Add, change or import holdings
      </Link>
      <PortfolioView data={data} firstView />
      {data.unavailable ? null : <DividendsPanel data={data} />}
    </AppShell>
  );
}
