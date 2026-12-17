import { AppShell } from '@/components/AppShell';
import { SmallCapsList } from '@/components/smallcaps/SmallCapsList';
import { getDashboardData } from '@/lib/data';
import { getStoredFundMoves } from '@/lib/investor-filings';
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
  const view = readResearch(data.signals, await getStoredFundMoves());
  return (
    <AppShell data={data}>
      {view ? <SmallCapsList rows={view.rows} themes={view.themes} /> : <SmallCapsList rows={[]} themes={[]} failed />}
    </AppShell>
  );
}
