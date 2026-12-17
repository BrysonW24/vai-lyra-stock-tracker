import Link from 'next/link';
import { cookies } from 'next/headers';
import { LayoutGrid } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { SettingsPanel } from '@/components/SettingsPanel';
import { ScanCoverageLine } from '@/components/ScanCoverageLine';
import { ShortNavToggle } from '@/components/simple/ShortNavToggle';
import { ViewModeToggle } from '@/components/simple/ViewModeToggle';
import { getDashboardData } from '@/lib/data';
import { parseShortNav, parseViewMode, SHORT_NAV_COOKIE, VIEW_MODE_COOKIE } from '@/lib/view-mode';

export const metadata = { title: 'View and scan settings' };

export default async function SettingsPage() {
  const data = await getDashboardData();
  const jar = await cookies();
  const viewMode = parseViewMode(jar.get(VIEW_MODE_COOKIE)?.value);
  const shortNav = parseShortNav(jar.get(SHORT_NAV_COOKIE)?.value);

  return (
    <AppShell data={data}>
      <div className="pb-28 xl:pb-6">
        <PageHeader title="View and scan settings" />
        <ScanCoverageLine data={data} className="mb-3" />
        <SettingsPanel
          data={data}
          navigation={
            <div className="terminal-panel rounded-panel p-4">
              <div className="flex items-center gap-2">
                <LayoutGrid size={16} className="text-accent" />
                <h2 className="text-body font-semibold text-ink">View and navigation</h2>
              </div>
              <div className="mt-3 space-y-3">
                <ViewModeToggle mode={viewMode} hint={false} />
                <ShortNavToggle on={shortNav} />
                {/* Off the Explore menu, so it is reached from here. */}
                <Link href="/data" className="inline-flex min-h-11 items-center text-sm text-blue-info hover:underline">
                  Stored data: what Lyra keeps, as stored
                </Link>
              </div>
            </div>
          }
        />
      </div>
    </AppShell>
  );
}
