/** The issue is public, so what the reader is shown and what GitHub is sent come from one place and must match. */
import { describe, expect, it } from 'vitest';
import { forGitHubIssue, gitHubIssueBody, issueText, type FeedbackType } from '@/lib/feedback/issue';

/** GitHub's side of it: a backslash before punctuation is not drawn, and neither is a zero-width joiner. */
const asDrawn = (text: string) => text.replace(/\\([\\`<[\]])/g, '$1').replace(/\u200d/g, '');

const MESSAGES = [
  'The radar chart is blank on Safari',
  '  Two lines,\nand a gap.\n\nThen more.  ',
  'Ask @lyra-bot about `NVDA` <b>now</b> [here](https://example.com) \\<!-- hidden -->',
  '![pic](https://example.com/p.png) & 100% of it',
  'x'.repeat(4000),
];

describe('the issue a reader is shown', () => {
  it.each(MESSAGES)('is the issue GitHub is sent: %#', (message) => {
    for (const type of ['idea', 'bug', 'other'] as FeedbackType[]) {
      const shown = issueText(type, message);
      const sent = gitHubIssueBody(type, message);
      expect(asDrawn(sent.title)).toBe(shown.title);
      expect(asDrawn(sent.body)).toBe(`${shown.words}\n\n---\n_${shown.footer}_`);
      expect(sent.labels).toEqual(shown.labels);
      expect(shown.words).toBe(message.trim());
    }
  });

  it('carries its kind and that a beta reader raised it', () => {
    expect(issueText('bug', 'a').labels).toEqual(['bug', 'beta']);
    expect(issueText('idea', 'a').labels).toEqual(['enhancement', 'beta']);
    expect(issueText('other', 'a').labels).toEqual(['feedback', 'beta']);
  });

  it('cuts a long title without splitting a character', () => {
    const { title } = issueText('bug', `${'a'.repeat(59)}🐞 and more`);
    expect(title).toBe(`🐞 Bug: ${'a'.repeat(59)}🐞…`);
  });
});

describe('the words on GitHub', () => {
  it('start no HTML, link, picture or code, and mention no one', () => {
    for (const message of MESSAGES) {
      const text = forGitHubIssue(message);
      expect(text.replace(/\\[\\`<[\]]/g, '')).not.toMatch(/[`<[\]]/);
      expect(text).not.toMatch(/@[a-z0-9]/i);
    }
  });
});
