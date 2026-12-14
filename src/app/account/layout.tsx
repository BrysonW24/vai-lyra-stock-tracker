import type { ReactNode } from 'react';
import { BackToAccount } from '@/components/account/BackToAccount';
import { AppShell } from '@/components/AppShell';
import { getDashboardData } from '@/lib/data';

/**
 * Shared shell for the settings family. /account is one list; each screen under it renders its own
 * panels, and this layout gives them the app chrome and the way back to the list.
 */
export default async function AccountLayout({ children }: { children: ReactNode }) {
  const data = await getDashboardData();

  return (
    <AppShell data={data}>
      <div className="space-y-3 pb-28 xl:pb-6">
        <BackToAccount />
        {children}
      </div>
    </AppShell>
  );
}
