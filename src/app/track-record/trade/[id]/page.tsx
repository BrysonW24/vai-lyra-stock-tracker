import { AppShell } from '@/components/AppShell';
import { DidItPay } from '@/components/track-record/DidItPay';
import { getDashboardData } from '@/lib/data';

export const metadata = {
  title: 'Did it pay?',
  description: 'One pretend trade, from the idea to the result, against simply holding the index fund.',
};

/**
 * One pretend trade as its own page. The address holds the trade's id and nothing else: no stock and no
 * person. The trade itself is read in the browser from the signed-in person's own route, so nothing of theirs
 * is drawn on the server or kept in a saved page.
 */
export default async function DidItPayPage({ params }: { params: Promise<{ id: string }> }) {
  const [data, { id }] = await Promise.all([getDashboardData(), params]);
  return (
    <AppShell data={data}>
      <DidItPay id={id} />
    </AppShell>
  );
}
