import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { TradeLogView } from '@/components/trades/TradeLogView';
import { getDashboardData } from '@/lib/data';
import { companyLine, groupsBySymbol } from '@/lib/group-names';

export const metadata = { title: 'Trade log' };

export default async function TradesPage() {
  const data = await getDashboardData();
  const solo = !(
    (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL) &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
  const groups = groupsBySymbol(data.tickers ?? []);
  const names: Record<string, string> = {};
  for (const { symbol, companyName } of [...(data.signals ?? []), ...(data.tickers ?? [])]) {
    const line = companyLine(companyName !== symbol ? companyName : null, groups[symbol]);
    if (line && !names[symbol]) names[symbol] = line;
  }

  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-4xl space-y-3 pb-28 xl:pb-6">
        <PageHeader title="Trade log" />
        <TradeLogView solo={solo} names={names} />
      </div>
    </AppShell>
  );
}
