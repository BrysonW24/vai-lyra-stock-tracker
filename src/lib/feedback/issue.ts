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
  /** When GitHub opened it, by GitHub's clock (ISO). */
  at: string;
}

export function coerceFeedbackType(raw: unknown): FeedbackType {
  return raw === 'bug' ? 'bug' : raw === 'other' ? 'other' : 'idea';
}

/**
 * The words as they are shown and posted. Characters that draw nothing are dropped, so no one can put text
 * on the page that the preview did not show. Spaces and blank lines that GitHub closes up are closed up here.
 */
export function plainWords(message: string): string {
  return message
    .replace(/\r\n?|[\v\f\u0085\u2028\u2029]/g, '\n')
    .replace(/\t/g, ' ')
    // Control, invisible, broken and unassigned-by-anyone characters. A new line and the two joiners that
    // emoji and some scripts need are kept.
    .replace(/(?![\n\u200c\u200d])[\p{Cc}\p{Cf}\p{Cs}\p{Co}\u{e0100}-\u{e01ef}]/gu, '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** The first words of a message on one line, as its title and "Your feedback" show them. */
export function firstWords(message: string): string {
  // GitHub draws `this` as code in a title and has no way to escape it, so the title shows an apostrophe.
  const line = Array.from(plainWords(message).replace(/\s+/g, ' ').replace(/`/g, "'"));
  return `${line.slice(0, TITLE_WORDS).join('').trimEnd()}${line.length > TITLE_WORDS ? '…' : ''}`;
}

/** The issue as it reads on GitHub. */
export function issueText(type: FeedbackType, message: string): IssueText {
  const { tag, label } = KINDS[type];
  return {
    title: `${tag}: ${firstWords(message)}`,
    words: plainWords(message),
    footer: 'Sent from the feedback box in the Lyra app.',
    labels: [label, BETA_LABEL],
  };
}

const JOINER = '\u200d';

/**
 * GitHub rewrites some plain text after the markdown is read, so a backslash cannot stop it: `@name` pings
 * that person from the maintainer's account, `#12` and a GitHub link land on someone else's issue, `:bug:`
 * turns into a picture, `$x$` into maths, a commit's number is cut short. A zero-width joiner in the middle
 * breaks each one and draws nothing. Web links stay as words for the same reason.
 */
function leftAlone(text: string): string {
  return text
    .replace(/[@#]/g, `$&${JOINER}`)
    .replace(/\$/g, `${JOINER}$&`)
    .replace(/:(?=\/\/|[\w+-]+:)/g, `:${JOINER}`)
    .replace(/www(?=\.)/gi, `$&${JOINER}`)
    .replace(/\bgh-(?=\d)/gi, `$&${JOINER}`)
    .replace(/\/(issues|pull|discussions)\/(?=\d)/gi, `$&${JOINER}`)
    .replace(/[0-9a-f]{7,}/gi, (run) => run.replace(/.{6}(?=.)/g, `$&${JOINER}`));
}

/**
 * The words written so GitHub shows them as typed: a backslash before everything markdown or HTML would
 * act on, anywhere in a line or only at its start. Checked against GitHub's own renderer, 21 Dec 2026.
 */
export function forGitHubIssue(text: string): string {
  return leftAlone(text)
    .replace(/[\\`*_~<[\]&|]/g, '\\$&')
    .replace(/^[>+=-]/gm, '\\$&')
    .replace(/^(\d+)([.)])/gm, '$1\\$2');
}

/** What the server sends GitHub for that text. */
export function gitHubIssueBody(type: FeedbackType, message: string): { title: string; body: string; labels: string[] } {
  const { title, words, footer, labels } = issueText(type, message);
  return { title: leftAlone(title), body: `${forGitHubIssue(words)}\n\n---\n_${footer}_`, labels };
}
