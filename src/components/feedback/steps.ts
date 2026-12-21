import { CircleCheck, Eye, Link as LinkIcon, PencilLine, Sparkles } from 'lucide-react';
import { GitHubMark } from '@/components/GitHubMark';
import type { FlowStep } from '@/components/ScreenKitCards';

/** How feedback works in one row, for the tour's last card and the card on Home. */
export const FEEDBACK_IN_FOUR: FlowStep[] = [
  { title: 'Write it', icon: PencilLine },
  { title: 'See it first', icon: Eye, group: 'practice' },
  { title: 'Post it', icon: GitHubMark },
  { title: 'Follow it', icon: LinkIcon },
];

/** After it is posted. "Read every day" joins these once the daily summary runs: until then it is not true. */
export const AFTER_POSTING: FlowStep[] = [
  { title: 'Closed when done', icon: CircleCheck },
  { title: "In What's New, if it ships", icon: Sparkles, group: 'discover' },
];
