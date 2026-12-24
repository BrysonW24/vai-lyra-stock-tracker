import { cookies } from 'next/headers';
import { AppShell } from '@/components/AppShell';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { getDashboardData } from '@/lib/data';
import { parseViewMode, VIEW_MODE_COOKIE } from '@/lib/view-mode';

export const metadata = { title: 'Portfolio holdings' };

export default async function PortfolioPage() {
  // Simple view keeps the one list at every width, as Watchlist does; Full view adds the wide table.
  const jar = await cookies();
  const simple = parseViewMode(jar.get(VIEW_MODE_COOKIE)?.value) === 'simple';
  const data = await getDashboardData();

  return (
    <AppShell data={data}>
      <PortfolioView data={data} firstView simple={simple} showDividends={!data.unavailable} tour={jar.get('lyra_demo')?.value === '1'} />
    </AppShell>
  );
}
