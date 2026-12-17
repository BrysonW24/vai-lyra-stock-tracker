'use client';

import { Tag } from '@/components/ScreenKit';
import { TickerLogo } from '@/components/TickerLogo';
import { DataMark } from '@/components/phone/DataLabel';
import type { Finding, FindingState } from '@/lib/findings/types';
import { ChevronRight, FileSearch } from 'lucide-react';

/**
 * The words for a finding's research status, one per lifecycle state (`FindingState`), never more.
 * Review risk is the only one drawn in caution.
 */
export const STATE_WORD: Record<FindingState, string> = {
  Monitor: 'Watching',
  'Watchlist candidate': 'Watchlist candidate',
  'Deep research candidate': 'Research candidate',
  'Paper-bot research queue': 'Queued for practice',
  'Review risk': 'Risk',
};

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
          {sample && <DataMark kind="sample" />}
        </span>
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
