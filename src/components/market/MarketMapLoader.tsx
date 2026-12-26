import { MarketMapCard, MarketMapFailed } from '@/components/market/MarketMapCard';
import { LocalTime } from '@/components/LocalTime';
import { heatMarket, type HeatMarket } from '@/lib/market/heat-map';
import { readScanList } from '@/lib/market/scan-list';
import type { DashboardData } from '@/types/scanner';

/** The map's figures, 'none' where Lyra's own scan has not run (Solo, the sample, a first day), or null when they could not be read. */
export async function readHeatMarket(data: DashboardData, now = new Date()): Promise<HeatMarket | 'none' | null> {
  if (data.unavailable) return null;
  if (data.mode !== 'supabase' || data.signals.length === 0) return 'none';
  const list = await readScanList(data.signals, now);
  return list && list.rows.length > 0 ? heatMarket(list.rows, data.signals, now) : null;
}

/** Home's "The market today". A server piece inside Suspense, so Home never waits on its read. */
export async function MarketMapLoader({ data }: { data: DashboardData }) {
  const market = await readHeatMarket(data);
  if (market === 'none') return null;
  return market ? <MarketMapCard market={market} /> : <MarketMapFailed lastScan={data.latestRun?.finishedAt ? <LocalTime iso={data.latestRun.finishedAt} /> : null} />;
}
