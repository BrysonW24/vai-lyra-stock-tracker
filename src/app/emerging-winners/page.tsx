import { Action, Notice } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { AppShell } from '@/components/AppShell';
import { DataUnavailable } from '@/components/DataUnavailable';
import { EmergingWinnerView } from '@/components/emerging-winner/EmergingWinnerView';
import { getDashboardData } from '@/lib/data';
import { loadEmergingWinnerQueue } from '@/lib/emerging-winner/load';
import { companyLine, groupsBySymbol } from '@/lib/group-names';

export const metadata = {
  title: 'Rising names',
  description:
    "Small caps that structurally resemble past winners - a beta, risk-gated research queue. Research, not advice.",
};

export const dynamic = 'force-dynamic';

export default async function EmergingWinnersPage() {
  const [data, queue] = await Promise.all([getDashboardData(), loadEmergingWinnerQueue()]);
  // "Company · industry" for the names the scan list knows; the rest show the model's own archetype.
  const groups = groupsBySymbol(data.tickers ?? []);
  const names: Record<string, string> = {};
  for (const { symbol, companyName } of [...(data.signals ?? []), ...(data.tickers ?? [])]) {
    const line = companyLine(companyName !== symbol ? companyName : null, groups[symbol]);
    if (line && !names[symbol]) names[symbol] = line;
  }
  return (
    <AppShell data={data}>
      {queue.unavailable ? <><PageHeader title="Rising names" /><DataUnavailable what="the Emerging Winner run" /></> : queue.demo ? (
        <div className="mx-auto max-w-3xl space-y-3">
          <PageHeader title="Rising names" sub="Small companies that resemble past winners" />
          <Notice kind="info" headline="Not running here" lines={['The Emerging Winner model is not switched on for this site.']} />
          <Action quiet wide href="/models">See the model&apos;s run log</Action>
        </div>
      ) : <EmergingWinnerView queue={queue} names={names} />}
    </AppShell>
  );
}
