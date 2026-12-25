'use client';

import { ArrowUpRight } from 'lucide-react';
import { Action, ICON, kitLabelClass } from '@/components/ScreenKit';
import { Sheet } from '@/components/ScreenKitForms';
import { KIND_NAME, dayOf } from '@/components/feedback/IssueRow';
import { PostSteps } from '@/components/feedback/PostSteps';
import type { RaisedRow } from '@/lib/feedback/raised';

/** Where a post stands, in the three steps. A state GitHub did not give draws no steps at all. */
function stepsOf(issue: RaisedRow): { steps: readonly [string, string, string]; done: 2 | 3 } | null {
  const posted = `Posted ${dayOf(issue.at)}`;
  if (issue.state === 'open') return { steps: [posted, 'Open now', 'Closed'], done: 2 };
  if (issue.state === 'closed') return { steps: [posted, 'Open', 'Closed'], done: 3 };
  if (issue.state === 'not_planned') return { steps: [posted, 'Open', 'Closed, not planned'], done: 3 };
  return null;
}

/**
 * One post, opened in Lyra (feedback-v3.html, 2): its number, what kind it is, its words and where it stands.
 * Open on GitHub comes first, Remove from this list second, and removing still asks before it does anything.
 */
export function PostSheet({ issue, onClose, onRemove }: { issue: RaisedRow; onClose: () => void; onRemove: () => void }) {
  const stands = stepsOf(issue);
  return (
    <Sheet open title={`#${issue.number}`} onClose={onClose}>
      <div className="grid gap-[12px]">
        <div>
          <p className={kitLabelClass}>{KIND_NAME[issue.kind]}</p>
          <p className="mt-[2px] text-body font-semibold text-ink [overflow-wrap:anywhere]">{issue.title}</p>
        </div>
        {stands ? (
          <PostSteps steps={stands.steps} done={stands.done} />
        ) : (
          <div className="text-small text-ink-3">
            <p>Posted {dayOf(issue.at)}.</p>
            {issue.state === 'missing' ? <p>Not found on GitHub.</p> : null}
          </div>
        )}
        <Action wide external href={issue.url}>
          Open on GitHub <ArrowUpRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} />
        </Action>
        <Action wide quiet onClick={onRemove}>
          Remove from this list
        </Action>
      </div>
    </Sheet>
  );
}
