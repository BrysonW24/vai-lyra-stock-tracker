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

/** What a post is, as the sheet names it. */
export const KIND_NAME: Record<FeedbackType, string> = { idea: 'Idea', bug: 'Bug', other: 'Other' };

export function dayOf(at: string): string {
  const when = new Date(at);
  const thisYear = when.getFullYear() === new Date().getFullYear();
  return when.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', ...(thisYear ? {} : { year: 'numeric' }) });
}

/**
 * One post in the list (feedback-v3.html, 1). With `onOpen` the whole row is one button that opens the post
 * in Lyra, where Open on GitHub and Remove from this list are. Without it (the confirm before removing) the
 * row only shows which post it is.
 */
export function IssueRow({ issue, onOpen }: { issue: RaisedRow; onOpen?: () => void }) {
  const { icon, group } = KIND[issue.kind];
  const facts = `#${issue.number} · ${dayOf(issue.at)}`;
  const state = issue.state === 'unread' ? null : <span className={`font-semibold ${issue.state === 'open' ? 'text-positive' : 'text-ink-2'}`}>{STATE[issue.state]}</span>;
  // The longer states take a line of their own, so a narrow phone cuts neither them nor the number.
  const long = issue.state === 'not_planned' || issue.state === 'missing';
  return (
    <HeadlineRow
      icon={icon}
      group={group}
      title={issue.title}
      onOpen={onOpen}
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
}
