import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { AppShell } from '@/components/AppShell';
import { SmallCapName } from '@/components/smallcaps/SmallCapName';
import { FilingsReading, SmallCapFilings } from '@/components/smallcaps/SmallCapFilings';
import { readNew } from '@/components/tickers/read-new';
import { whatIsNew } from '@/components/tickers/what-is-new';
import { readDailyScores, withDailyScores } from '@/lib/daily-scores';
import { getDashboardData } from '@/lib/data';
import { getFundMovesRead } from '@/lib/investor-filings';
import { isRetired } from '@/lib/retired-symbols';
import { tickerPageState } from '@/lib/scan-coverage';
import { readContractCoverage } from '@/lib/small-contracts';
import { buildSmallCapDetail } from '@/lib/small-caps-view';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/** The tab is named for the company: "POWL · Lyra". */
export async function generateMetadata({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  return { title: decodeURIComponent(symbol).toUpperCase() };
}

export default async function SmallCapNamePage({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  const data = await getDashboardData();
  const fundRead = await getFundMovesRead();
  const daily = data.mode === 'supabase' ? await readDailyScores() : [];
  const detail = buildSmallCapDetail(decodeURIComponent(symbol), withDailyScores(data.signals, daily), data.unavailable === true || daily === null, fundRead.moves, fundRead.status, data.latestRun);
  if (!detail) notFound();
  // Open and the ticker only when the ticker page has a score to open: its own test, with the names retired by hand.
  const inScan = tickerPageState(detail.symbol, data);
  // Stored insider purchases and contracts: contracts are read for all 30 names, scanned or not.
  const [found, coverage] = await Promise.all([readNew(detail.symbol), readContractCoverage(createSupabaseServerClient)]);
  const news = whatIsNew(found);
  // With no database there is no once-a-day read to speak of, and a company in the scan keeps the scan's own price.
  const read = daily?.find((row) => row.symbol === detail.symbol);
  const outside = data.mode === 'supabase' && inScan !== 'scanned';
  // With the scan unread, nothing says the company is outside it, so a missing row is not called a missing read. With no
  // company read lately (the job is off, or stopped) there is no card: it would say only that there is nothing to say.
  const missing = daily === null || inScan === 'unread' ? 'unavailable' : daily.length ? 'not lately' : undefined;
  const latest = outside ? (read ?? missing) : undefined;
  // The ticker page opens on the once-a-day score too, unless the scan could not be read: it is not asked for then.
  const opens = inScan === 'scanned' || (inScan === 'not-scanned' && read !== undefined && !data.retiredSymbols?.includes(detail.symbol));
  const tickerPage = !opens ? inScan : (await isRetired(detail.symbol)) ? 'not-scanned' : 'scanned';
  return (
    <AppShell data={data}>
      <SmallCapName detail={detail} tickerPage={tickerPage} news={news} coverage={coverage} latest={latest} filings={<Suspense fallback={<FilingsReading />}><SmallCapFilings symbol={detail.symbol} /></Suspense>} />
    </AppShell>
  );
}
