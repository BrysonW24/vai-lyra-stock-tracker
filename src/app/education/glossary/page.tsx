import { AppShell } from '@/components/AppShell';
import { SourceLine } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { GLOSSARY_TERM_COUNT, LyraGlossary } from '@/components/education/LyraGlossary';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Glossary' };

const COUNT_WORDS: Record<number, string> = { 1: 'One term', 2: 'Two terms', 3: 'Three terms', 4: 'Four terms', 5: 'Five terms', 6: 'Six terms' };

/** The glossary (learn-glossary.html): its own page, reached from Guides. */
export default async function GlossaryPage() {
  const data = await getDashboardData();
  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-xl space-y-3 pb-28 xl:pb-6">
        <PageHeader title="Glossary" backHref="/education" />
        <LyraGlossary />
        <SourceLine words={`${COUNT_WORDS[GLOSSARY_TERM_COUNT] ?? `${GLOSSARY_TERM_COUNT} terms`} Lyra uses everywhere.`} />
      </div>
    </AppShell>
  );
}
