'use client';

import type { ReactNode } from 'react';
import { BookOpen, Library } from 'lucide-react';
import { ListCard, PlainRow } from '@/components/ScreenKit';
import { OpeningRow } from '@/components/ScreenKitForms';
import { OpenOnHash } from './OpenOnHash';

/**
 * Learn's reference rows (learn-home.html): the glossary, opening in place, and All topics, which opens
 * its own page. A client component because the rows' icons are components, and a server page cannot
 * hand a component to a client one; the page passes only the counts and the glossary itself.
 */
export function LookSomethingUp({
  glossary,
  glossaryCount,
  topicCount,
}: {
  glossary: ReactNode;
  glossaryCount: number;
  topicCount: number;
}) {
  return (
    <>
      <ListCard label="Look something up">
        <OpeningRow name="Glossary" second={`${glossaryCount} terms`} icon={BookOpen} group="learn">
          {glossary}
        </OpeningRow>
        <PlainRow name="All topics" second={`${topicCount} topics`} icon={Library} group="learn" href="/education/topics" chevron />
      </ListCard>
      <OpenOnHash id="glossary" />
    </>
  );
}
