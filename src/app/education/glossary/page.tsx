import { AppShell } from '@/components/AppShell';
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
        {/* As drawn: the line alone, with no link. The glossary is the explanation, so nothing more sits
            behind it (the kit's source line always draws a link to How Lyra works). */}
        <p className="text-xs leading-relaxed text-ink-3">The words Lyra and its lessons use, in plain terms.</p>
      </div>
    </AppShell>
  );
}
