'use client';

import { Tag } from '@/components/ScreenKit';
import { TickerLogo } from '@/components/TickerLogo';
import { DataMark } from '@/components/phone/DataLabel';
import { STATE_WORD, type Finding, type FindingState } from '@/lib/findings/types';

export { STATE_WORD };
import { ChevronRight, FileSearch } from 'lucide-react';

/** "11 Dec" from an ISO time, in the reader's Sydney day; the text as given when it is not one. */
function day(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'Australia/Sydney' });
}

/** The time in Sydney, "3:53am". */
function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Australia/Sydney' }).replace(/\s/g, '').toLowerCase();
}

/** Both on one day, so the times say which came first: "from 7:54am on 15 Dec; replaced 8:54am". */
function earlierWords(found: string, replaced: string): string {
  if (day(found) === day(replaced)) return `Earlier finding, from ${clock(found)} on ${day(found)}; replaced ${clock(replaced)}`;
  return `Earlier finding, from ${day(found)}; replaced ${day(replaced)}`;
}

export function StateTag({ state }: { state: FindingState }) {
  return <Tag kind={state === 'Review risk' ? 'caution' : 'info'}>{STATE_WORD[state]}</Tag>;
}

/**
 * One finding in the feed, as a row: what was found, which name and its status, and the score at the
 * right. Tapping it opens the finding, where the evidence, the scores and what could be wrong sit.
 */
export function FindingCard({ finding, onOpen, sample = false }: { finding: Finding; onOpen: (id: string) => void; sample?: boolean }) {
  const rated = finding.scores.total > 0;
  return (
    <button
      type="button"
      onClick={() => onOpen(finding.id)}
      className="flex min-h-[60px] w-full items-start gap-[12px] py-[10px] text-left"
    >
      {finding.symbol ? (
        <TickerLogo symbol={finding.symbol} size={36} drawn />
      ) : (
        <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-well text-ink-3">
          <FileSearch size={18} strokeWidth={1.75} />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block break-words text-body font-semibold text-ink">{finding.title}</span>
        <span className="mt-0.5 block break-words text-xs text-ink-3">{finding.summary}</span>
        <span className="mt-1 flex flex-wrap items-center gap-1.5">
          {finding.symbol && <span className="font-mono text-xs font-semibold text-ink-2">{finding.symbol}</span>}
          <StateTag state={finding.state} />
          {sample && <DataMark kind="example" />}
        </span>
        {!sample && finding.createdAt ? (
          <span className="mt-1 block text-xs text-ink-3">
            {finding.replacedOn ? earlierWords(finding.createdAt, finding.replacedOn) : `Found ${day(finding.createdAt)}`}
          </span>
        ) : null}
      </span>
      <span className="shrink-0 text-right">
        <span className="numeric block font-mono text-title font-bold tabular-nums text-ink">{rated ? finding.scores.total : 'NR'}</span>
        <span className="block text-xs text-ink-3">{rated ? 'score' : 'not rated'}</span>
        <span className="mt-1 inline-flex min-h-6 items-center gap-0.5 text-xs text-ink-3">
          Open finding <ChevronRight aria-hidden size={14} />
        </span>
      </span>
    </button>
  );
}
