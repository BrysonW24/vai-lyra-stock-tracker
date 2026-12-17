import { Suspense } from 'react';
import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { EducationHub } from '@/components/education/EducationHub';
import { LearningPath } from '@/components/education/LearningPath';
import { LookSomethingUp } from '@/components/education/LookSomethingUp';
import { GLOSSARY_TERM_COUNT, LyraGlossary } from '@/components/education/LyraGlossary';
import { getDashboardData } from '@/lib/data';
import { EDUCATION_MODULES } from '@/lib/education';

export const metadata = { title: 'Guides' };

type Props = { searchParams?: Promise<Record<string, string | string[] | undefined>> };

/**
 * Learn (learn-home.html): today's lesson first, then the reference pages as rows that open in place.
 * A link that names a topic (`?module=`, from a tip's "Learn more") opens the topics row on that topic;
 * a link to #glossary opens the glossary row. The course tracks drawn in the mockup wait on approved
 * lessons and are not built here.
 */
export default async function EducationPage({ searchParams }: Props) {
  const [data, params] = await Promise.all([getDashboardData(), searchParams]);
  const named = typeof params?.module === 'string' ? params.module : undefined;
  const cameForATopic = Boolean(named && EDUCATION_MODULES.some((m) => m.id === named));

  return (
    <AppShell data={data}>
      <div className="mb-3"><PageHeader title="Guides" sub="Continue a lesson or look up a term." /></div>
      <div className="space-y-3 pb-28 xl:pb-6">
        <LearningPath />
        <LookSomethingUp
          glossary={<LyraGlossary inRow />}
          glossaryCount={GLOSSARY_TERM_COUNT}
          topics={
            <Suspense fallback={<div className="text-xs text-ink-3">Loading topics...</div>}>
              <EducationHub signals={data.signals} />
            </Suspense>
          }
          topicCount={EDUCATION_MODULES.length}
          topicsOpen={cameForATopic}
        />
      </div>
    </AppShell>
  );
}
