import { AppShell } from '@/components/AppShell';
import { SmallCapsList } from '@/components/smallcaps/SmallCapsList';
import { readDailyScores, withDailyScores } from '@/lib/daily-scores';
import { getDashboardData } from '@/lib/data';
import { fundStatusWords } from '@/lib/world-radar';
import { getFundMovesRead } from '@/lib/investor-filings';
import { buildSmallCapsView, type SmallCapsView } from '@/lib/small-caps-view';

export const metadata = { title: 'Small companies' };

/**
 * The written research is compiled into the app, so it is read here, on the server. A failed read of
 * today's scan does not hide it: only the price momentum part of a score comes from the scan.
 */
function readResearch(signals: Parameters<typeof buildSmallCapsView>[0], fundMoves: Parameters<typeof buildSmallCapsView>[1]): SmallCapsView | null {
  try {
    return buildSmallCapsView(signals, fundMoves);
  } catch {
    return null;
  }
}

export default async function SmallCapsPage() {
  const data = await getDashboardData();
  const funds = await getFundMovesRead();
  const daily = data.mode === 'supabase' ? await readDailyScores() : [];
  const view = readResearch(withDailyScores(data.signals, daily), funds.moves);
  // Only a failed read is a notice: with no database connected (Solo) there is nothing to read and nothing to warn about.
  const unknown = funds.status === 'failed' ? fundStatusWords('failed') : null;
  const fundNote = unknown ? `${unknown.charAt(0).toUpperCase()}${unknown.slice(1)}` : undefined;
  return (
    <AppShell data={data}>
      {view ? <SmallCapsList rows={view.rows} themes={view.themes} fundNote={fundNote} scan={view.scan} /> : <SmallCapsList rows={[]} themes={[]} failed />}
    </AppShell>
  );
}
