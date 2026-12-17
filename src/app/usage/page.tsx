import { AppShell } from '@/components/AppShell';
import { UsageDashboard } from '@/components/UsageDashboard';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Your activity' };

/**
 * Your activity - a private, on-device usage page (time on app, sessions, questions asked, and the
 * pages used most). The stats live in the browser, so the page shell is server-rendered and the
 * dashboard itself reads local storage on the client.
 */
export default async function UsagePage() {
  const data = await getDashboardData();
  return (
    <AppShell data={data}>
      <UsageDashboard />
    </AppShell>
  );
}
