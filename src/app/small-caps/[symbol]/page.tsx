import { notFound } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { SmallCapName } from '@/components/smallcaps/SmallCapName';
import { readNew } from '@/components/tickers/read-new';
import { whatIsNew } from '@/components/tickers/what-is-new';
import { readDailyScores, withDailyScores } from '@/lib/daily-scores';
import { getDashboardData } from '@/lib/data';
import { getFundMovesRead } from '@/lib/investor-filings';
import { isRetired } from '@/lib/retired-symbols';
import { tickerPageState } from '@/lib/scan-coverage';
import { buildSmallCapDetail } from '@/lib/small-caps-view';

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
  const detail = buildSmallCapDetail(decodeURIComponent(symbol), withDailyScores(data.signals, daily), data.unavailable === true || daily === null, fundRead.moves, fundRead.status);
  if (!detail) notFound();
  // Open and the ticker only when the ticker page has a score to open: its own test, with the names retired by hand.
  const inScan = tickerPageState(detail.symbol, data);
  // Stored insider purchases and contracts: contracts are read for all 30 names, scanned or not.
  const news = whatIsNew(await readNew(detail.symbol));
  const tickerPage = inScan === 'scanned' && (await isRetired(detail.symbol)) ? 'not-scanned' : inScan;
  return (
    <AppShell data={data}>
      <SmallCapName detail={detail} tickerPage={tickerPage} news={news} />
    </AppShell>
  );
}
