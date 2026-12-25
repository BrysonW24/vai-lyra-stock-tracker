import { AppShell } from '@/components/AppShell';
import { AskPage } from '@/components/chat/AskPage';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Ask Lyra' };

export default async function AskRoute() {
  const data = await getDashboardData();
  return (
    <AppShell data={data}>
      <AskPage />
    </AppShell>
  );
}
