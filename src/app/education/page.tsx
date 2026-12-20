import { redirect } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { Sentences } from '@/components/Sentences';
import { LookSomethingUp } from '@/components/education/LookSomethingUp';
import { TodayCard, TracksCard } from '@/components/education/LearnProgressViews';
import { GLOSSARY_TERM_COUNT } from '@/lib/glossary';
import { getDashboardData } from '@/lib/data';
import { EDUCATION_MODULES, getModuleHref } from '@/lib/education';

export const metadata = { title: 'Learn' };

type Props = { searchParams?: Promise<Record<string, string | string[] | undefined>> };

/**
 * Learn (learn-home.html): today's lesson with its track's journey and one button, the tracks with
 * their progress, then the reference pages as rows, and the line that lessons never say buy or sell.
 * The levels, each level's topics and the beginner walkthrough are Your learning path
 * (/education/path), opened from the Level row on Your progress. Older links still land: #glossary
 * goes to the glossary, a topic named by `?module=` goes to that topic's page, and `?track=beginner`
 * (Home's "New to trading: start here") opens here on today's lesson, lesson 1 of Lyra itself on a
 * first visit.
 */
export default async function EducationPage({ searchParams }: Props) {
  const params = await searchParams;
  const named = typeof params?.module === 'string' ? params.module : undefined;
  if (named && EDUCATION_MODULES.some((m) => m.id === named)) redirect(getModuleHref(named));
  const data = await getDashboardData();

  return (
    <AppShell data={data}>
      <div className="mx-auto grid max-w-xl grid-cols-[minmax(0,1fr)] gap-[12px] pb-28 xl:pb-6">
        <PageHeader title="Learn" backFallback="/" />
        <TodayCard />
        <TracksCard />
        <LookSomethingUp glossaryCount={GLOSSARY_TERM_COUNT} topicCount={EDUCATION_MODULES.length} />
        <p className="px-[6px] text-center text-xs leading-[1.6] text-ink-3">
          <Sentences plain headline="Lessons teach how to think." lines={['Lyra never says buy or sell.']} />
        </p>
      </div>
    </AppShell>
  );
}
