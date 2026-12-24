import { AppShell } from '@/components/AppShell';
import { PaperBotView } from '@/components/paper-bot/PaperBotView';
import { getDashboardData } from '@/lib/data';
import { paperBotOpenedFromOffer, readPaperBotStart } from '@/lib/trading/paper-bot-link';

export const metadata = { title: 'Practice account' };

/**
 * Paper Bot page - the human-in-the-loop surface for the deterministic, paper-only spine.
 * Live trading is disabled by design; the AI explains, the user approves, deterministic code fills
 * on paper through the existing risk engine + simulator.
 */
export default async function PaperBotPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const isTour = params?.tour === 'true';
  // A link that names a company opens the draft on it (src/lib/trading/paper-bot-link.ts). The tour keeps its own example.
  const start = isTour ? null : readPaperBotStart(params);
  const data = await getDashboardData();
  // On a site with accounts, a reader who is not signed in has no position alerts to read. Loaded only
  // there, so a site with no accounts never touches the account client. A failed check is not a guest.
  const guest = data.mode === 'supabase'
    && (await import('@/lib/supabase/server').then((server) => server.getSessionUser()).then((user) => !user).catch(() => false));

  return (
    <AppShell data={data}>
      <PaperBotView isTour={isTour} guest={guest} start={start ?? undefined} offered={!isTour && paperBotOpenedFromOffer(params)} />
    </AppShell>
  );
}
