import { cookies } from 'next/headers';
import { AppShell } from '@/components/AppShell';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { getCalendarEventsLive } from '@/lib/calendar-live';
import { getDashboardData, getSampleBook } from '@/lib/data';
import { TOUR_BOOK_COOKIE, tourShown } from '@/lib/looking-around';
import { getAccountLimits } from '@/lib/next-reader';
import { lookCalendar } from '@/lib/portfolio-look';
import { parseViewMode, VIEW_MODE_COOKIE } from '@/lib/view-mode';

export const metadata = { title: 'Portfolio holdings' };

export default async function PortfolioPage() {
  // Simple view keeps the one list at every width, as Watchlist does; Full view adds the wide table.
  const simple = parseViewMode((await cookies()).get(VIEW_MODE_COOKIE)?.value) === 'simple';
  const [data, calendar, limits] = await Promise.all([getDashboardData(), getCalendarEventsLive().catch(() => null), getAccountLimits()]);
  // Null for everyone but a visitor on Look around, whose Portfolio opens on the sample.
  const sample = data.lookAround ? await getSampleBook() : null;

  return (
    <AppShell data={data}>
      <PortfolioView data={data} calendar={lookCalendar(calendar)} limits={limits} firstView simple={simple} showDividends={!data.unavailable} sample={sample} start={tourShown((await cookies()).get(TOUR_BOOK_COOKIE)?.value)} />
    </AppShell>
  );
}
