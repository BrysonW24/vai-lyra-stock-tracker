import { AppShell } from '@/components/AppShell';
import { BriefingView } from '@/components/briefing/BriefingView';
import { getBriefings } from '@/lib/briefing-live';
import { getDashboardData } from '@/lib/data';
import { bookFor } from '@/lib/updates/book';

export const metadata = { title: 'AI Briefing' };

/**
 * The AI briefing page - the in-app home of the evening briefing the worker sends to Telegram and
 * push. Every account can read it here whether or not a channel is connected, which is what makes
 * "everyone who has the app gets it" true rather than hoped for.
 */
export default async function BriefingPage({ searchParams }: { searchParams?: Promise<{ story?: string | string[] }> }) {
  const [data, dataset, asked] = await Promise.all([getDashboardData(), getBriefings(), searchParams]);
  // A headline on Home or Updates names its story.
  const story = typeof asked?.story === 'string' ? asked.story : undefined;
  // Each row's line under its headline names the company as the reader's list does ("NBIS · Nebius Group · ...").
  const named = new Set(dataset.briefings.flatMap((briefing) => briefing.items.flatMap((item) => item.lyraSymbols)));
  const companies = Object.fromEntries(
    data.tickers.filter((ticker) => named.has(ticker.symbol)).map((ticker) => [ticker.symbol, { name: ticker.companyName, industry: ticker.industry }]),
  );

  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-3xl space-y-3 pb-28 xl:pb-6">
        <BriefingView key={story} story={story} briefings={dataset.briefings} source={dataset.source} failed={dataset.failed} companies={companies} book={bookFor(data)} />
      </div>
    </AppShell>
  );
}
