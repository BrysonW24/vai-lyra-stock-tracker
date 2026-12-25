import { notFound } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { EconomyFigure } from '@/components/economy/EconomyReport';
import { holdsEconomyFigures } from '@/lib/ai/prompts/economy-facts';
import { getDashboardData } from '@/lib/data';
import { getEconomyRead } from '@/lib/economy/live';
import { localDayIso } from '@/lib/local-day';

/** The tab says what the head says: explore-economy.html frame 3 heads a figure with the page it belongs to. */
export const metadata = {
  title: 'Australian Economy',
  description: 'One official ABS or RBA figure: its chart, its parts, when the next figures come and what it means.',
};

// As /economy: each series is cached for a few hours and a failed fetch is an honest gap, so this never throws.
export const dynamic = 'force-dynamic';

/** One economy figure as its own page, where a tile opens on a phone (explore-economy.html frame 3). */
export default async function EconomyFigurePage({ params }: { params: Promise<{ figure: string }> }) {
  const { figure } = await params;
  const [data, read] = await Promise.all([getDashboardData(), getEconomyRead({ charts: true, kept: true })]);
  // An id no figure has is not a page. When nothing could be fetched at all, the page says so instead.
  const known = [...read.questions.flatMap((q) => q.indicators), ...read.context].some((i) => i.id === figure);
  if (!known && !read.empty) notFound();
  return (
    <AppShell data={data} pageFigures={holdsEconomyFigures(`/economy/${figure}`, read)}>
      <EconomyFigure read={read} id={figure} today={localDayIso(new Date())} />
    </AppShell>
  );
}
