import type { ReactNode } from 'react';
import { AppShell } from '@/components/AppShell';
import { getDashboardData } from '@/lib/data';

/**
 * Shared shell for the settings family. /account is one list; each screen under it renders its own
 * panels, and this layout gives them the app chrome; each page's own header carries the way back.
 */
export default async function AccountLayout({ children }: { children: ReactNode }) {
  const data = await getDashboardData();

  return (
    <AppShell data={data}>
      <div className="space-y-3 pb-28 xl:pb-6">
        {children}
      </div>
    </AppShell>
  );
}
