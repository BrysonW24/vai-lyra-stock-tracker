import { AppShell } from '@/components/AppShell';
import { TradeLogView } from '@/components/trades/TradeLogView';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Your trades' };

export default async function TradesPage() {
  const data = await getDashboardData();
  const solo = !(
    (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL) &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  return (
    <AppShell data={data}>
      <div className="space-y-3 pb-28 xl:pb-6">
        <div className="terminal-panel overflow-hidden rounded-panel">
          <div className="border-b border-line px-3 py-3">
            <h1 className="text-sm font-semibold uppercase tracking-[0.14em] text-ink-title">Your trades</h1>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-3 max-md:text-xs">
              Your own record: every buy or sell you have logged through Lyra, newest first. Undo reverses the latest logged change for that symbol. Tracking and research only - not a brokerage.
            </p>
          </div>
          <div className="p-3">
            <TradeLogView solo={solo} />
          </div>
        </div>
      </div>
    </AppShell>
  );
}
