import { redirect } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { LearningPath } from '@/components/education/LearningPath';
import { LookSomethingUp } from '@/components/education/LookSomethingUp';
import { GLOSSARY_TERM_COUNT } from '@/components/education/LyraGlossary';
import { getDashboardData } from '@/lib/data';
import { EDUCATION_MODULES, getModuleHref } from '@/lib/education';
import { TRACKS, trackHref } from '@/lib/lessons';
import { ListCard, PlainRow } from '@/components/ScreenKit';

export const metadata = { title: 'Guides' };

type Props = { searchParams?: Promise<Record<string, string | string[] | undefined>> };

/**
 * Learn (learn-home.html): today's lesson first, then the reference pages as rows: the Glossary and All
 * topics each open their own page. Older links still land: #glossary goes to the glossary, and a topic
 * named by `?module=` (kept in messages and tips) goes to that topic's page. The course tracks drawn in
 * the mockup wait on approved lessons and are not built here.
 */
export default async function EducationPage({ searchParams }: Props) {
  const params = await searchParams;
  const named = typeof params?.module === 'string' ? params.module : undefined;
  if (named && EDUCATION_MODULES.some((m) => m.id === named)) redirect(getModuleHref(named));
  const data = await getDashboardData();

  return (
    <AppShell data={data}>
      <div className="mb-3"><PageHeader title="Guides" sub="Continue a lesson or look up a term." /></div>
      <div className="space-y-3 pb-28 xl:pb-6">
        <LearningPath />
        <ListCard title="Tracks">
          {TRACKS.map((track) => (
            <PlainRow key={track.id} name={track.title} second={`${track.lessons.length} ${track.lessons.length === 1 ? 'lesson' : 'lessons'}`} href={trackHref(track.id)} chevron />
          ))}
        </ListCard>
        <LookSomethingUp glossaryCount={GLOSSARY_TERM_COUNT} topicCount={EDUCATION_MODULES.length} />
      </div>
    </AppShell>
  );
}
