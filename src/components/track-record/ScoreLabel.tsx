'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Tag } from '@/components/ScreenKit';
import { scoreLabel, scoreTag, SCORE_LABEL_OPENS } from '@/lib/score-label';
import type { PassMark } from '@/lib/score-test';

/** The verdict alone: this read never makes the server measure the record. See `?mark=1` in api/track-record. */
export const MARK_URL = '/api/track-record?mark=1';

/** One read per page load, however many labels a page draws. A failed read is tried again. */
let markRead: Promise<PassMark | null> | null = null;

function readMark(): Promise<PassMark | null> {
  markRead ??= fetch(MARK_URL)
    .then((res) => res.json())
    .then((body: { ok?: boolean; mark?: PassMark | null }) => {
      if (!body.ok) throw new Error('unavailable');
      return body.mark ?? null;
    })
    .catch(() => {
      markRead = null;
      return null;
    });
  return markRead;
}

/** For tests: forget the page's one read. */
export function forgetMarkRead(): void {
  markRead = null;
}

/** The verdict as the page's one read gives it; null until it is read, or when it cannot be. */
function useMark(given?: PassMark | null): PassMark | null {
  const [read, setRead] = useState<PassMark | null>(null);
  useEffect(() => {
    if (given !== undefined) return;
    let live = true;
    void readMark().then((found) => live && setRead(found));
    return () => {
      live = false;
    };
  }, [given]);
  return given !== undefined ? given : read;
}

/**
 * The short tag beside the title of a card that is the Strong list (src/lib/score-label.ts): "Reading list" until
 * the score passes its test. It is words only, never a link: the page's one full line, at its foot, opens Track Record.
 */
export function ScoreTag({ mark }: { mark?: PassMark | null }) {
  const { words, passed } = scoreTag(useMark(mark));
  return (
    <span data-score-tag={passed ? 'passed' : 'not-proven'}>
      <Tag kind={passed ? 'good' : 'plain'}>{words}</Tag>
    </span>
  );
}

/**
 * The one line beside a score, the Strong list or a rise rate (src/lib/score-label.ts), linking to Track Record.
 *
 * It is one box of one height in every state, so nothing under it moves: 44px holds the words on one line or, on
 * a narrow phone, on two. The caution is drawn at once, before the verdict is read, and stays if the read fails.
 * Only a read that says the test has passed changes the words.
 * It is a link, so it is never drawn inside another link. `mark` is for a caller that already holds the verdict.
 */
export function ScoreLabel({ mark, className = '' }: { mark?: PassMark | null; className?: string }) {
  const { words, passed } = scoreLabel(useMark(mark));
  return (
    <p data-score-label={passed ? 'passed' : 'not-proven'} className={`flex h-11 items-center text-xs leading-4 text-ink-3 ${className}`}>
      <Link href="/track-record" prefetch={false} aria-label={`${words.replace(/\.$/, '')}. ${SCORE_LABEL_OPENS}`} className="inline-flex h-11 min-h-[44px] items-center text-blue-info underline underline-offset-2">
        {words}
      </Link>
    </p>
  );
}
