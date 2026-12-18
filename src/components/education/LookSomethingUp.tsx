'use client';

import { BookOpen, Dumbbell, Library, TrendingUp } from 'lucide-react';
import { lessonsLearned } from '@/lib/learn-progress';
import { useLearnProgress } from './LearnProgressViews';
import { ListCard, PlainRow } from '@/components/ScreenKit';
import { OpenOnHash } from './OpenOnHash';

/**
 * Learn's reference rows (learn-home.html): Practice, Your progress, the Glossary and All topics, each opening its own page. A
 * client component because the rows' icons are components, and a server page cannot hand a component
 * to a client one; the page passes only the counts.
 */
export function LookSomethingUp({ glossaryCount, topicCount }: { glossaryCount: number; topicCount: number }) {
  const progress = useLearnProgress();
  return (
    <>
      <ListCard label="Look something up">
        <PlainRow name="Practice" second="Try it on real past charts" icon={Dumbbell} group="learn" href="/education/practice" chevron />
        <PlainRow name="Your progress" second={progress ? `${lessonsLearned(progress)} ${lessonsLearned(progress) === 1 ? 'lesson' : 'lessons'} learned` : 'Lessons and this week'} icon={TrendingUp} group="learn" href="/education/progress" chevron />
        <PlainRow name="Glossary" second={`${glossaryCount} terms`} icon={BookOpen} group="learn" href="/education/glossary" chevron />
        <PlainRow name="All topics" second={`${topicCount} topics`} icon={Library} group="learn" href="/education/topics" chevron />
      </ListCard>
      <OpenOnHash id="glossary" href="/education/glossary" />
    </>
  );
}
