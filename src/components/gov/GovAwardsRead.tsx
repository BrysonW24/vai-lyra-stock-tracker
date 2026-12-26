import { after } from 'next/server';
import { tickerPagesFor } from '@/app/themes/[slug]/ticker-pages';
import { GovAwardsView } from '@/components/gov/GovAwardsView';
import type { getDashboardData } from '@/lib/data';
import { resolveGovAwards } from '@/lib/ingestion/usaspending';
import { readWeekContracts } from '@/lib/new-this-week';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getThemes } from '@/lib/world-radar';

/** The awards, streamed in behind the page. They are kept company by company, so this waits only when none are held. */
export async function GovAwardsRead({ title, data }: { title: string; data: Awaited<ReturnType<typeof getDashboardData>> }) {
  const db = await createSupabaseServerClient().catch(() => null);
  const [awards, week] = await Promise.all([resolveGovAwards(), readWeekContracts(db as Parameters<typeof readWeekContracts>[0])]);
  // Only a stock page that can open is offered from an opened contract.
  const pages = await tickerPagesFor([...new Set((week?.contracts ?? []).map((contract) => contract.tickers[0]!))], data);
  const { rest } = awards;
  if (rest) {
    try {
      after(() => rest);
    } catch {
      // Outside a request (a render in a test) there is no "after": the next view reads the rest.
    }
  }
  return (
    // The view draws the header: an opened award takes its place, and a failed read changes its second line.
    <GovAwardsView
      title={title}
      companies={Object.fromEntries(data.signals.map((s) => [s.symbol, s.companyName]))}
      industries={Object.fromEntries(data.tickers.filter((t) => t.industry).map((t) => [t.symbol, t.industry]))}
      themes={Object.fromEntries(getThemes().map((theme) => [theme.slug, theme.name]))}
      week={week}
      stockPages={Object.keys(pages).filter((symbol) => pages[symbol] === 'scanned')}
      awards={awards.awards}
      source={awards.source}
      fetchedAt={awards.fetchedAt}
      liveAwardCount={awards.liveAwardCount}
      readStatus={awards.readStatus}
      recipientsSucceeded={awards.recipientsSucceeded}
      recipientsQueried={awards.recipientsQueried}
      sourceSilent={awards.sourceSilent}
      stillReading={Boolean(rest)}
    />
  );
}
