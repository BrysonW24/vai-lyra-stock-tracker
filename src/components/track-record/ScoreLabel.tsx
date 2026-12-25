'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { scoreLabel, SCORE_LABEL_OPENS } from '@/lib/score-label';
import type { PassMark } from '@/lib/score-test';
import { readRecord } from './TrackRecordLink';

/**
 * The one line beside a score, the Strong list or a rise rate (src/lib/score-label.ts), linking to Track Record.
 *
 * It is one line of one height in every state, so nothing under it moves: the caution is drawn at once, before
 * the verdict is read, and stays if the read fails. Only a read that says the test has passed changes the words.
 * `mark` is for a caller that already holds the verdict.
 */
export function ScoreLabel({ mark, className = '' }: { mark?: PassMark | null; className?: string }) {
  const [read, setRead] = useState<PassMark | null>(null);
  useEffect(() => {
    if (mark !== undefined) return;
    let live = true;
    void readRecord().then((record) => live && setRead(record?.mark ?? null));
    return () => {
      live = false;
    };
  }, [mark]);

  const { words, passed } = scoreLabel(mark !== undefined ? mark : read);
  return (
    <p data-score-label={passed ? 'passed' : 'not-proven'} className={`flex min-h-11 items-center text-xs text-ink-3 ${className}`}>
      <Link href="/track-record" prefetch={false} aria-label={`${words}. ${SCORE_LABEL_OPENS}`} className="inline-flex min-h-11 items-center whitespace-nowrap text-blue-info underline underline-offset-2">
        {words}
      </Link>
    </p>
  );
}
