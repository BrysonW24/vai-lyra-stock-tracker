import { Suspense } from 'react';
import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { EducationHub } from '@/components/education/EducationHub';
import { LearningPath } from '@/components/education/LearningPath';
import { LyraGlossary } from '@/components/education/LyraGlossary';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Guides' };

export default async function EducationPage() {
  const data = await getDashboardData();

  return (
    <AppShell data={data}>
      <div className="mb-3"><PageHeader title="Guides" sub="Continue a lesson or look up a term." /></div>
      <div className="space-y-3 pb-28 xl:pb-6">
        <LearningPath />
        <LyraGlossary />
        <Suspense fallback={<div className="font-mono text-xs text-ink-3">Loading Academy...</div>}>
          <EducationHub signals={data.signals} />
        </Suspense>
      </div>
    </AppShell>
  );
}
