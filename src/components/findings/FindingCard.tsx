'use client';

import { Tag } from '@/components/ScreenKit';
import { TickerLogo } from '@/components/TickerLogo';
import { DataMark } from '@/components/phone/DataLabel';
import { STATE_WORD, type Finding, type FindingState } from '@/lib/findings/types';

export { STATE_WORD };
import { FileSearch } from 'lucide-react';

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
 * The name a finding is about, as the render's second line: "XVOX1 · Example Voice Systems · AI voice
 * infrastructure". The company only when it is more than the ticker again, and the theme only when it
 * reads as words: a bare key such as "space-economy" waits in the opened finding.
 */
export function aboutWords(finding: Finding): string {
  const company = finding.entities.find((e) => e.type === 'company' && e.id === finding.symbol)?.name;
  const theme = finding.entities.find((e) => e.type === 'theme')?.name;
  const words = (name: string | undefined) => (name && /[A-Z\s]/.test(name) ? name : undefined);
  return [finding.symbol, company && company !== finding.symbol ? company : undefined, words(theme)].filter(Boolean).join(' · ');
}

/**
 * One finding in the feed, as explore-findings.html draws it: the logo, what was found, the name it is
 * about, and its status at the end. Tapping it opens the finding, where the summary, the scores, the
 * evidence and what could be wrong sit.
 */
export function FindingCard({ finding, onOpen, sample = false }: { finding: Finding; onOpen: (id: string) => void; sample?: boolean }) {
  const about = aboutWords(finding);
  return (
    <button
      type="button"
      onClick={() => onOpen(finding.id)}
      className="flex min-h-[60px] w-full items-center gap-[12px] py-[10px] text-left"
    >
      {finding.symbol ? (
        <TickerLogo symbol={finding.symbol} size={36} drawn />
      ) : (
        <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-well text-ink-3">
          <FileSearch size={18} strokeWidth={1.75} />
        </span>
      )}
      {/* The words keep 100px, or their longest word if it is wider: with less room than that the status goes under them. */}
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-[12px] gap-y-[6px]">
        <span className="min-w-min flex-[1_1_100px]">
          <span className="block break-words text-body font-semibold leading-[1.25] text-ink">{finding.title}</span>
          {about ? <span className="mt-0.5 block break-words text-xs text-ink-3">{about}</span> : null}
          {/* Not in the render, which draws examples only: a reader's own finding keeps its day, so an earlier one never reads as current. */}
          {!sample && finding.createdAt ? (
            <span className="mt-1 block text-xs text-ink-3">
              {finding.replacedOn ? earlierWords(finding.createdAt, finding.replacedOn) : `Found ${day(finding.createdAt)}`}
            </span>
          ) : null}
        </span>
        {/* The status at the end, as drawn; an example also says it is one. The score is in the opened finding. */}
        <span className="ml-auto flex shrink-0 flex-col items-end gap-1">
          <StateTag state={finding.state} />
          {sample && <DataMark kind="example" />}
        </span>
      </span>
    </button>
  );
}
