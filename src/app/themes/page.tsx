import { AppShell } from '@/components/AppShell';
import { SourceLine } from '@/components/ScreenKit';
import { ThemeRadar } from '@/components/themes/ThemeRadar';
import { getDashboardData } from '@/lib/data';
import { readTurning } from '@/lib/market/turning-read';
import { RESEARCH_AS_OF } from '@/lib/research-as-of';
import { getCapitalEvents, getThemes } from '@/lib/world-radar';

export const metadata = { title: 'Themes' };

export default async function ThemesPage() {
  const [data, turning] = await Promise.all([getDashboardData(), readTurning()]);
  return (
    <AppShell data={data}>
      <div className="grid min-w-0 grid-cols-1 gap-[12px] pb-28 xl:pb-6">
        <ThemeRadar themes={getThemes()} newest={getCapitalEvents().slice(0, 8)} turning={turning} source={<SourceLine words={`Lyra research, written ${RESEARCH_AS_OF}`} />} />
      </div>
    </AppShell>
  );
}
