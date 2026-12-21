'use client';

import { Book, CirclePlay, List, Trophy } from 'lucide-react';
import { lessonsLearned } from '@/lib/learn-progress';
import { lessonsWord, useLearnProgress } from './LearnProgressViews';
import { ListCard, PlainRow } from '@/components/ScreenKit';
import { OpenOnHash } from './OpenOnHash';

/**
 * Learn's reference rows (learn-home.html): Practice, Your progress, the Glossary and All topics, each
 * opening its own page, with the render's icons and its counts at the end of the row. A client
 * component because the rows' icons are components, and a server page cannot hand a component to a
 * client one; the page passes only the counts.
 */
export function LookSomethingUp({ glossaryCount, topicCount }: { glossaryCount: number; topicCount: number }) {
  const progress = useLearnProgress();
  return (
    <>
      <ListCard label="Look something up">
        {/* "past": Practice uses past charts only, and says so on each card (learn-practice.html). */}
        <PlainRow name="Practice" second="Try it on real past charts" icon={CirclePlay} group="learn" href="/education/practice" chevron />
        <PlainRow name="Your progress" value={progress ? lessonsWord(lessonsLearned(progress)) : undefined} icon={Trophy} group="discover" href="/education/progress" chevron />
        <PlainRow name="Glossary" value={`${glossaryCount} terms`} icon={Book} group="learn" href="/education/glossary" chevron />
        <PlainRow name="All topics" value={String(topicCount)} icon={List} group="research" href="/education/topics" chevron />
      </ListCard>
      <OpenOnHash id="glossary" href="/education/glossary" />
    </>
  );
}
