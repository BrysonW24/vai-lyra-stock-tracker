import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { LyraGlossary } from '@/components/education/LyraGlossary';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Glossary' };

/** The glossary (learn-glossary-v3.html): its own page, reached from Learn. It only explains, so it has no main button. */
export default async function GlossaryPage() {
  const data = await getDashboardData();
  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-xl space-y-3 pb-28 xl:pb-6">
        <PageHeader title="Glossary" sub="The words Lyra and its lessons use, in plain terms." backHref="/education" />
        <LyraGlossary />
      </div>
    </AppShell>
  );
}
