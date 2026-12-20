import { AppShell } from '@/components/AppShell';
import { SourceLine } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { LyraGlossary } from '@/components/education/LyraGlossary';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Glossary' };

/** The glossary (learn-glossary.html): its own page, reached from Guides. */
export default async function GlossaryPage() {
  const data = await getDashboardData();
  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-xl space-y-3 pb-28 xl:pb-6">
        <PageHeader title="Glossary" backHref="/education" />
        <LyraGlossary />
        <SourceLine words="The words Lyra and its lessons use, in plain terms." />
      </div>
    </AppShell>
  );
}
