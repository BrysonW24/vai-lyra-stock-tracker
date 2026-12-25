'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { PassMark } from '@/lib/score-test';
import { dateWithAge } from '@/lib/track-record';

interface RecordRead {
  newest: string | null;
  /** The market test's verdict, or null when the record has no test to give. */
  mark: PassMark | null;
}

/** One read per page load, however many surfaces show the link or the label. A failed read is tried again. */
let recordRead: Promise<RecordRead | null> | null = null;

export function readRecord(): Promise<RecordRead | null> {
  recordRead ??= fetch('/api/track-record')
    .then((res) => res.json())
    .then((body: { ok?: boolean; window?: { to: string } | null; scoreTest?: { passMark?: PassMark } | null }) => {
      if (!body.ok) throw new Error('unavailable');
      return { newest: body.window?.to ?? null, mark: body.scoreTest?.passMark ?? null };
    })
    .catch(() => {
      recordRead = null;
      return null;
    });
  return recordRead;
}

/** For tests: forget the page's one read. */
export function forgetRecordRead(): void {
  recordRead = null;
}

const readNewest = (): Promise<string | null> => readRecord().then((read) => read?.newest ?? null);

/**
 * The way from a signal or score to the record of how earlier ones resolved. It states how old the
 * record is and nothing about how good it was. `age={false}` where the age is already on screen.
 */
export function TrackRecordLink({ age = true, className = '' }: { age?: boolean; className?: string }) {
  const [newest, setNewest] = useState<string | null>(null);
  useEffect(() => {
    if (!age) return;
    let live = true;
    void readNewest().then((day) => live && setNewest(day));
    return () => {
      live = false;
    };
  }, [age]);

  return (
    <p className={`flex flex-wrap items-center gap-x-2 text-[12px] text-ink-3 ${className}`}>
      <Link href="/track-record" className="inline-flex min-h-[28px] items-center text-blue-info underline underline-offset-2 max-sm:min-h-[44px] [@media(pointer:coarse)]:min-h-11">
        How past signals turned out
      </Link>
      {newest && <span>Newest signal in the record: {dateWithAge(newest)}</span>}
    </p>
  );
}
