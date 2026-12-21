'use client';

import { Bug, Lightbulb, MessageSquare, type LucideIcon } from 'lucide-react';
import { HeadlineRow, type TileGroup } from '@/components/ScreenKit';
import type { FeedbackType } from '@/lib/feedback/issue';
import type { IssueState, RaisedRow } from '@/lib/feedback/raised';

const KIND: Record<FeedbackType, { icon: LucideIcon; group: TileGroup }> = {
  idea: { icon: Lightbulb, group: 'practice' },
  bug: { icon: Bug, group: 'desk' },
  other: { icon: MessageSquare, group: 'discover' },
};

/**
 * `unread` has no words: a state that is not known is not shown at all. `missing` says only that the number
 * was not found: a moved issue, or a changed repository, reads the same as a deleted one and its link still works.
 */
const STATE: Record<Exclude<IssueState, 'unread'>, string> = {
  open: 'Open',
  closed: 'Closed',
  not_planned: 'Closed, not planned',
  missing: 'Not found on GitHub',
};

function dayOf(at: string): string {
  const when = new Date(at);
  const thisYear = when.getFullYear() === new Date().getFullYear();
  return when.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', ...(thisYear ? {} : { year: 'numeric' }) });
}

/**
 * One post in the list: its first words open it on GitHub, and `onRemove` adds "Remove from this list" under
 * them, a tap area of its own. With neither (the confirm) the row only shows which post it is.
 */
export function IssueRow({ issue, linked = true, onRemove }: { issue: RaisedRow; linked?: boolean; onRemove?: () => void }) {
  const { icon, group } = KIND[issue.kind];
  const facts = `#${issue.number} · ${dayOf(issue.at)}`;
  const state = issue.state === 'unread' ? null : <span className={`font-semibold ${issue.state === 'open' ? 'text-positive' : 'text-ink-2'}`}>{STATE[issue.state]}</span>;
  // The longer states take a line of their own, so a narrow phone cuts neither them nor the number.
  const long = issue.state === 'not_planned' || issue.state === 'missing';
  const post = (
    <HeadlineRow
      icon={icon}
      group={group}
      title={issue.title}
      external
      href={linked ? issue.url : undefined}
      meta={
        long ? (
          <>
            <span className="block">{state}</span>
            <span className="block">{facts}</span>
          </>
        ) : (
          <>
            {state}
            {state ? ' · ' : null}
            {facts}
          </>
        )
      }
    />
  );
  if (!onRemove) return post;
  return (
    <li className="border-b border-line last:border-b-0">
      <ul role="none">{post}</ul>
      {/* In line with the words above it: the 36px tile and its 12px gap. */}
      <button type="button" aria-label={`Remove from this list: ${issue.title}`} onClick={onRemove} className="-mt-[8px] flex min-h-[44px] w-full items-center pl-[48px] text-sub text-ink-2 hover:underline">
        Remove from this list
      </button>
    </li>
  );
}
