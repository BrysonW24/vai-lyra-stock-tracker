/**
 * What a reader's feedback looks like as a GitHub issue.
 *
 * The repository is public, so the feedback box shows the reader this text before anything is sent, and
 * the server posts this same text: both call `issueText`, so what they saw is what goes up. The words,
 * a kind and two labels are all there is. The function takes nothing else, so it has no way to carry
 * an email, an account, a holding, a device or an address.
 *
 * Pure and dependency-free: it runs in the browser and in the route.
 */

export type FeedbackType = 'idea' | 'bug' | 'other';

/** On every issue the app files: `gh issue list --label beta --state all` lists them. */
export const BETA_LABEL = 'beta';

const KINDS: Record<FeedbackType, { tag: string; label: string }> = {
  bug: { tag: '🐞 Bug', label: 'bug' },
  other: { tag: '💬 Feedback', label: 'feedback' },
  idea: { tag: '💡 Idea', label: 'enhancement' },
};

const TITLE_WORDS = 60;

export interface IssueText {
  title: string;
  words: string;
  /** The last line: where the words came from. */
  footer: string;
  labels: string[];
}

export interface FiledIssue {
  number: number;
  url: string;
}

export function coerceFeedbackType(raw: unknown): FeedbackType {
  return raw === 'bug' ? 'bug' : raw === 'other' ? 'other' : 'idea';
}

/** The issue as it reads on GitHub. */
export function issueText(type: FeedbackType, message: string): IssueText {
  const { tag, label } = KINDS[type];
  const words = message.trim();
  const line = Array.from(words.replace(/\s+/g, ' '));
  return {
    title: `${tag}: ${line.slice(0, TITLE_WORDS).join('').trimEnd()}${line.length > TITLE_WORDS ? '…' : ''}`,
    words,
    footer: 'Sent from the feedback box in the Lyra app.',
    labels: [label, BETA_LABEL],
  };
}

/** `@name` would ping that GitHub user from the maintainer's account; a zero-width joiner after `@` mentions no one and reads the same. */
const mentionsNoOne = (text: string) => text.replace(/@/g, '@\u200d');

/**
 * The words written so GitHub shows them as typed. A backslash keeps `<` from starting HTML (a hidden
 * comment, an image), `[` from starting a link whose text hides where it goes, and a backtick from
 * starting code, where these backslashes would show.
 */
export function forGitHubIssue(text: string): string {
  return mentionsNoOne(text.replace(/[\\`<[\]]/g, '\\$&'));
}

/** What the server sends GitHub for that text. */
export function gitHubIssueBody(type: FeedbackType, message: string): { title: string; body: string; labels: string[] } {
  const { title, words, footer, labels } = issueText(type, message);
  return { title: mentionsNoOne(title), body: `${forGitHubIssue(words)}\n\n---\n_${footer}_`, labels };
}
