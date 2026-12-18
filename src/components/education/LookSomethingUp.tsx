'use client';

import { BookOpen, Library } from 'lucide-react';
import { ListCard, PlainRow } from '@/components/ScreenKit';
import { OpenOnHash } from './OpenOnHash';

/**
 * Learn's reference rows (learn-home.html): the Glossary and All topics, each opening its own page. A
 * client component because the rows' icons are components, and a server page cannot hand a component
 * to a client one; the page passes only the counts.
 */
export function LookSomethingUp({ glossaryCount, topicCount }: { glossaryCount: number; topicCount: number }) {
  return (
    <>
      <ListCard label="Look something up">
        <PlainRow name="Glossary" second={`${glossaryCount} terms`} icon={BookOpen} group="learn" href="/education/glossary" chevron />
        <PlainRow name="All topics" second={`${topicCount} topics`} icon={Library} group="learn" href="/education/topics" chevron />
      </ListCard>
      <OpenOnHash id="glossary" href="/education/glossary" />
    </>
  );
}
