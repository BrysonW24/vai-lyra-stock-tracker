import { cookies } from 'next/headers';
import { AppShell } from '@/components/AppShell';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { getDashboardData, getSampleBook } from '@/lib/data';
import { TOUR_BOOK_COOKIE, tourShown } from '@/lib/looking-around';
import { parseViewMode, VIEW_MODE_COOKIE } from '@/lib/view-mode';

export const metadata = { title: 'Portfolio holdings' };

export default async function PortfolioPage() {
  // Simple view keeps the one list at every width, as Watchlist does; Full view adds the wide table.
  const simple = parseViewMode((await cookies()).get(VIEW_MODE_COOKIE)?.value) === 'simple';
  const data = await getDashboardData();
  // Null for everyone but a visitor on Look around, whose Portfolio opens on the sample.
  const sample = data.lookAround ? await getSampleBook() : null;

  return (
    <AppShell data={data}>
      <PortfolioView data={data} firstView simple={simple} showDividends={!data.unavailable} sample={sample} start={tourShown((await cookies()).get(TOUR_BOOK_COOKIE)?.value)} />
    </AppShell>
  );
}
