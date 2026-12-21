import { AccountSettings } from '@/components/AccountSettings';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Advanced' };

export default async function AdvancedPage() {
  const data = await getDashboardData();
  // The same names the Scan list counts: an account's switched-on names; without one, those with a real score.
  const scored = new Set(data.signals.filter((signal) => !signal.sample).map((signal) => signal.symbol));
  const scanned = data.tickers.filter((ticker) =>
    data.mode === 'supabase' ? ticker.isActive && ticker.scanEnabled !== false : scored.has(ticker.symbol),
  ).length;
  return <AccountSettings section="advanced" scanCount={scanned} />;
}
