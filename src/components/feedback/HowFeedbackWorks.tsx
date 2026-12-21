import { Eye, PencilLine } from 'lucide-react';
import { GitHubMark } from '@/components/GitHubMark';
import { GroupLabel, Tag } from '@/components/ScreenKit';
import { FlowSteps, IssueCard } from '@/components/ScreenKitCards';
import { SendFeedback } from '@/components/feedback/SendFeedback';
import { AFTER_POSTING } from '@/components/feedback/steps';
import { issueText } from '@/lib/feedback/issue';

const EXAMPLE = 'Show the price before the market opens';

/**
 * How feedback works, in pictures (feedback.html, 2 and 3): what you write, the post you see first, and the
 * number you get. Support and How Lyra works share it. Only drawn where feedback becomes a GitHub issue.
 */
export function HowFeedbackWorks() {
  return (
    <div className="grid gap-[16px]">
      <FlowSteps
        label="How feedback works"
        steps={[
          { title: 'Write it', icon: PencilLine, says: EXAMPLE },
          { title: 'See what will be public', icon: Eye, group: 'practice', picture: <IssueCard compact label="An example post" title={issueText('idea', EXAMPLE).title} /> },
          {
            title: 'Post it, and get its number',
            icon: GitHubMark,
            picture: (
              <span className="flex flex-wrap gap-[8px]">
                <Tag>#1512</Tag>
                <Tag kind="good">Open</Tag>
              </span>
            ),
          },
        ]}
      />
      <div className="grid gap-[12px] md:grid-cols-[2fr_1fr] md:items-end">
        <div className="grid gap-[12px]">
          <GroupLabel>Then</GroupLabel>
          <FlowSteps short label="After you post it" steps={AFTER_POSTING} />
        </div>
        <SendFeedback wide />
      </div>
    </div>
  );
}
