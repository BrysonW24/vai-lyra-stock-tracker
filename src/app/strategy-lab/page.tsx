import { Suspense } from 'react';
import { AppShell } from '@/components/AppShell';
import { StrategyLab } from '@/components/strategy/StrategyLab';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Test a rule' };

export default async function StrategyLabPage() {
  const data = await getDashboardData();

  return (
    <AppShell data={data}>
      <Suspense fallback={<div className="terminal-panel rounded-panel p-4 text-sm text-ink-3">Loading the rule sets...</div>}>
        <StrategyLab signals={data.signals} industries={Object.fromEntries(data.tickers.map((ticker) => [ticker.symbol, ticker.industry]))} />
      </Suspense>
    </AppShell>
  );
}
