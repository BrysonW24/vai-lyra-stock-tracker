import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { getDashboardData } from '@/lib/data';
import { MovesTogetherSamples } from './Samples';

export const metadata = { title: 'Visual library: How holdings move together' };

/** Portfolio's own cards with made-up holdings, so a browser can measure them (tests/e2e/moves-together-fit.e2e.ts). Nothing links here. */
export default async function VisualLibraryMovesTogetherPage() {
  return (
    <AppShell data={await getDashboardData()}>
      <div className="grid min-w-0 grid-cols-1 gap-[24px] pb-28 xl:pb-6">
        <PageHeader title="How holdings move together" sub="Made-up holdings, for measuring" backHref="/visual-library" />
        <MovesTogetherSamples />
      </div>
    </AppShell>
  );
}
