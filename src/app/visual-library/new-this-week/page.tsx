import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { SimpleNewThisWeek } from '@/components/simple/SimpleNewThisWeek';
import { getDashboardData } from '@/lib/data';
import type { NewThisWeek } from '@/lib/new-this-week';

export const metadata = { title: 'Visual library: New this week' };

const since = '2026-12-02';
/** Made-up counts: as drawn, the longest words a tile can hold, themes from an earlier read, and none of them read. */
const WEEKS: Array<[string, NewThisWeek | undefined]> = [
  ['waiting', undefined],
  ['drawn', { since, smallCaps: ['AAA', 'BBB', 'CCC'], contracts: 2, themes: ['Quantum'] }],
  ['long', { since, smallCaps: Array.from({ length: 12 }, (_, i) => `NW${i}`), contracts: 128, themes: ['AI chain: servers and networking'] }],
  ['wide-word', { since, smallCaps: [], contracts: 0, themes: ['Cybersecurity'] }],
  ['not-scanned', { since, smallCaps: 'not scanned', contracts: 2, themes: ['Quantum'] }],
  ['earlier', { since, smallCaps: [], contracts: 0, themes: ['Quantum'], themesTo: '2026-12-09' }],
  ['missing', { since, smallCaps: null, contracts: null, themes: null }],
];

/** Home's own card with made-up counts, so a browser can measure it (tests/e2e/new-this-week-fit.e2e.ts). Nothing links here. */
export default async function VisualLibraryNewThisWeekPage() {
  return (
    <AppShell data={await getDashboardData()}>
      <div className="grid min-w-0 grid-cols-1 gap-[12px] pb-28 xl:pb-6">
        <PageHeader title="New this week" sub="Made-up counts, for measuring" backHref="/visual-library" />
        {WEEKS.map(([name, week]) => <div key={name} data-week={name}><SimpleNewThisWeek week={week} /></div>)}
      </div>
    </AppShell>
  );
}
