import { Action } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { AppShell } from '@/components/AppShell';
import { DataUnavailable } from '@/components/DataUnavailable';
import { EmergingWinnerView } from '@/components/emerging-winner/EmergingWinnerView';
import { getDashboardData } from '@/lib/data';
import { loadEmergingWinnerQueue } from '@/lib/emerging-winner/load';

export const metadata = {
  title: 'Rising names',
  description:
    "Small caps that structurally resemble past winners - a beta, risk-gated research queue. Research, not advice.",
};

export const dynamic = 'force-dynamic';

export default async function EmergingWinnersPage() {
  const [data, queue] = await Promise.all([getDashboardData(), loadEmergingWinnerQueue()]);
  return (
    <AppShell data={data}>
      {queue.unavailable ? <><PageHeader title="Rising names" /><DataUnavailable what="the Emerging Winner run" /></> : queue.demo ? (
        <section className="terminal-panel rounded-panel p-4">
          <PageHeader title="Rising names" sub="Small companies that resemble past winners." />
          <p className="mt-2 text-sm text-ink-2">The engine is not live yet. Candidates will appear here after a run is available.</p>
          <Action quiet wide className="mt-4" href="/models">Explore the model</Action>
        </section>
      ) : <EmergingWinnerView queue={queue} />}
    </AppShell>
  );
}
