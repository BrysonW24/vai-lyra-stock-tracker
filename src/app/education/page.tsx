import { Suspense } from 'react';
import { AppShell } from '@/components/AppShell';
import { PageHeading } from '@/components/PageHeading';
import { EducationHub } from '@/components/education/EducationHub';
import { LearningPath } from '@/components/education/LearningPath';
import { LyraGlossary } from '@/components/education/LyraGlossary';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Education' };

export default async function EducationPage() {
  const data = await getDashboardData();

  return (
    <AppShell data={data}>
      <PageHeading>Education</PageHeading>
      <div className="space-y-3 pb-28 xl:pb-6">
        <LearningPath />
        <LyraGlossary />
        <Suspense fallback={<div className="font-mono text-xs text-[#8190a0]">Loading Academy...</div>}>
          <EducationHub signals={data.signals} />
        </Suspense>
      </div>
    </AppShell>
  );
}
