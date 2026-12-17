'use client';

import type { ReactNode } from 'react';
import { BookOpen, Library } from 'lucide-react';
import { ListCard } from '@/components/ScreenKit';
import { OpeningRow } from '@/components/ScreenKitForms';
import { OpenOnHash } from './OpenOnHash';

/**
 * Learn's reference rows (learn-home.html): the glossary and the topics, each opening in place.
 * A client component because the rows' icons are components, and a server page cannot hand a
 * component to a client one; the page passes only the counts, whether a topic was named, and the
 * contents themselves.
 */
export function LookSomethingUp({
  glossary,
  glossaryCount,
  topics,
  topicCount,
  topicsOpen,
}: {
  glossary: ReactNode;
  glossaryCount: number;
  topics: ReactNode;
  topicCount: number;
  /** A link named a topic: open on it. */
  topicsOpen: boolean;
}) {
  return (
    <>
      <ListCard label="Look something up">
        <OpeningRow name="Glossary" second={`${glossaryCount} terms`} icon={BookOpen} group="learn">
          {glossary}
        </OpeningRow>
        <OpeningRow name="All topics" second={`${topicCount} topics`} icon={Library} group="learn" open={topicsOpen}>
          {topics}
        </OpeningRow>
      </ListCard>
      <OpenOnHash id="glossary" />
    </>
  );
}
