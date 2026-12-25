import { redirect } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { Action } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { Sentences } from '@/components/Sentences';
import { LookSomethingUp } from '@/components/education/LookSomethingUp';
import { LearnHome, TodayLine } from '@/components/education/LearnHome';
import { GLOSSARY_TERM_COUNT } from '@/lib/glossary';
import { getDashboardData } from '@/lib/data';
import { EDUCATION_MODULES, getModuleHref } from '@/lib/education';

export const metadata = { title: 'Guides' };

type Props = { searchParams?: Promise<Record<string, string | string[] | undefined>> };

/**
 * Guides (learn-home-v3.html, titled with the menu's name: the name you tap is the name you land on,
 * ruling 21 Dec): today's lesson with its picture and one button, the week, the tracks with their
 * progress, then the reference pages as rows, and the line that lessons never say buy or sell.
 * The levels, each level's topics and the beginner walkthrough are Your learning path
 * (/education/path), opened from the Level row on Your progress. Older links still land: #glossary
 * goes to the glossary, a topic named by `?module=` goes to that topic's page, and `?track=beginner`
 * (Home's "New to trading: start here" and "Continue the basics") goes to Your learning path with the
 * beginner walkthrough open, one tap from Home as it was when the walkthrough sat here.
 */
export default async function EducationPage({ searchParams }: Props) {
  const params = await searchParams;
  const named = typeof params?.module === 'string' ? params.module : undefined;
  if (named && EDUCATION_MODULES.some((m) => m.id === named)) redirect(getModuleHref(named));
  if (params?.track === 'beginner') redirect('/education/path?track=beginner');
  const data = await getDashboardData();

  return (
    <AppShell data={data}>
      <div className="mx-auto grid max-w-xl grid-cols-[minmax(0,1fr)] gap-[12px] pb-28 xl:max-w-[1160px] xl:pb-6">
        <PageHeader title="Guides" sub={<TodayLine />} backFallback="/" />
        <LearnHome>
          <LookSomethingUp glossaryCount={GLOSSARY_TERM_COUNT} topicCount={EDUCATION_MODULES.length} />
        </LearnHome>
        <Action quiet wide href="/education/tracks">Lessons in pictures</Action>
        <p className="px-[6px] text-center text-xs leading-[1.6] text-ink-3">
          <Sentences plain headline="Lessons teach how to think." lines={['Lyra never says buy or sell.']} />
        </p>
      </div>
    </AppShell>
  );
}
