/** The issue is public, so what the reader is shown and what GitHub is sent come from one place and must match. */
import { describe, expect, it } from 'vitest';
import { forGitHubIssue, gitHubIssueBody, issueText, plainWords, publicWords, type FeedbackType } from '@/lib/feedback/issue';
import { MARK } from '@/lib/feedback/personal';

/** GitHub's side of it: a backslash before punctuation is not drawn, and neither is a zero-width joiner. */
const asDrawn = (text: string) => text.replace(/\\([!-/:-@[-`{-~])/g, '$1').replace(/\u200d/g, '');

const MESSAGES = [
  'The radar chart is blank on Safari',
  '  Two lines,\nand a gap.\n\nThen more.  ',
  'Ask @lyra-bot about `NVDA` <b>now</b> [here](https://example.com) \\<!-- hidden -->',
  '![pic](https://example.com/p.png) & 100% of it',
  '# Not a heading\n- not a list\n1. nor this\n> or this\n---',
  'x'.repeat(4000),
];

describe('the issue a reader is shown', () => {
  it.each(MESSAGES)('is the issue GitHub is sent: %#', (message) => {
    for (const type of ['idea', 'bug', 'other'] as FeedbackType[]) {
      const shown = issueText(type, message);
      const sent = gitHubIssueBody(type, message);
      expect(asDrawn(sent.title)).toBe(shown.title);
      expect(asDrawn(sent.body)).toBe(shown.words ? `${shown.words}\n\n---\n_${shown.footer}_` : `_${shown.footer}_`);
      expect(sent.labels).toEqual(shown.labels);
      // Nothing typed is lost but a link, an address or an amount, which is marked: it is in the title, the body or both.
      const shownWords = `${shown.title} ${shown.words}`;
      for (const word of publicWords(message).split(/\s+/)) expect(shownWords).toContain(word.replace(/\.$/, ''));
    }
  });

  it('carries its kind and that a beta reader raised it', () => {
    expect(issueText('bug', 'a').labels).toEqual(['bug', 'beta']);
    expect(issueText('idea', 'a').labels).toEqual(['enhancement', 'beta']);
    expect(issueText('other', 'a').labels).toEqual(['feedback', 'beta']);
  });

  it.each([
    ["Show the price before the market opens. At 8am it still says Friday's close.", 'Show the price before the market opens', "At 8am it still says Friday's close."],
    ['Why is this red? It rose', 'Why is this red?', 'It rose'],
    ['The chart is blank\nI tapped 1M.\nThen 1Y.', 'The chart is blank', 'I tapped 1M.\nThen 1Y.'],
    ['Add dark mode.', 'Add dark mode', ''],
    ['Add U.S. banks, e.g. JPM, with a P/E under 12.5 today', 'Add U.S. banks, e.g. JPM, with a P/E under 12.5 today', ''],
    ['Add U.S. banks, e.g. JPM, at $1.50 a share', `Add U.S. banks, e.g. JPM, at ${MARK.amount} a share`, ''],
  ])('says a short first sentence once, as the title: %s', (message, title, words) => {
    expect(issueText('idea', message)).toMatchObject({ title: `💡 Idea: ${title}`, words });
  });

  it('keeps a long first sentence whole in the body', () => {
    const message = `${'very '.repeat(20)}long. Then more.`;
    expect(issueText('bug', message)).toMatchObject({ title: `🐞 Bug: ${'very '.repeat(12).trim()}…`, words: message });
  });

  it('cuts a long title without splitting a character', () => {
    const { title } = issueText('bug', `${'a'.repeat(59)}🐞 and more`);
    expect(title).toBe(`🐞 Bug: ${'a'.repeat(59)}🐞…`);
  });

  it('has no backtick in its title, where GitHub would draw code and drop it', () => {
    expect(issueText('bug', 'The `NVDA` page is blank')).toMatchObject({ title: "🐞 Bug: The 'NVDA' page is blank", words: 'The `NVDA` page is blank' });
  });
});

/** The repository is public: whatever sends the words, the post never carries these. */
describe('what a public post never carries', () => {
  const typed = 'See https://example.com/a. I put in $5,000, write to me@example.com\nMore at www.example.org and 200 shares';

  it('a link, an email address or a money amount, in what is shown and in what GitHub is sent', () => {
    for (const type of ['idea', 'bug', 'other'] as FeedbackType[]) {
      const shown = issueText(type, typed);
      const sent = gitHubIssueBody(type, typed);
      for (const text of [shown.title, shown.words, sent.title, sent.body]) {
        for (const gone of ['example.com', 'example.org', '5,000', '200 shares', 'me@']) expect(text).not.toContain(gone);
      }
      expect(shown.title.endsWith(`: See ${MARK.link}`)).toBe(true);
      expect(shown.words).toBe(`I put in ${MARK.amount}, write to ${MARK.email}\nMore at ${MARK.link} and ${MARK.amount}`);
    }
  });

  it("the reader's own tickers, which the box takes out before it shows the post", () => {
    const words = publicWords('CBA.AX is wrong at $120', ['NVDA', 'CBA.AX']);
    expect(words).toBe(`${MARK.ticker} is wrong at ${MARK.amount}`);
    // What the box shows and sends is what the server posts: it has nothing more to take out.
    expect(publicWords(words)).toBe(words);
    expect(issueText('bug', words).title).toBe(`🐞 Bug: ${words}`);
    expect(asDrawn(gitHubIssueBody('bug', words).title)).toBe(`🐞 Bug: ${words}`);
    // The server has no list, so a post that reaches it with a ticker in it keeps the ticker.
    expect(issueText('bug', 'NVDA is wrong').title).toBe('🐞 Bug: NVDA is wrong');
  });

  it('is said in the title too, where the first sentence held it', () => {
    expect(issueText('bug', 'https://example.com is blank. It was fine.')).toMatchObject({ title: `🐞 Bug: ${MARK.link} is blank`, words: 'It was fine.' });
  });

  it('draws a mark as words on GitHub, not as a link', () => {
    expect(asDrawn(forGitHubIssue(`${MARK.link} ${MARK.email} ${MARK.amount} ${MARK.ticker}`))).toBe(`${MARK.link} ${MARK.email} ${MARK.amount} ${MARK.ticker}`);
  });
});

describe('the words a reader typed', () => {
  it('lose anything that draws nothing, so no text can be posted that the reader was not shown', () => {
    const tags = Array.from('ignore this', (letter) => String.fromCodePoint(0xe0000 + letter.codePointAt(0)!)).join('');
    expect(plainWords(`Blank\u200b page${tags}\u202e\u0000\ufeff\ud800`)).toBe('Blank page');
    expect(plainWords(`\u200b${tags}\u2060`)).toBe('');
  });

  it('keep emoji, accents and other scripts', () => {
    const words = '👨‍👩‍👧 café 漢字 می‌خواهم ✅️';
    expect(plainWords(words)).toBe(words);
  });

  it('close up the spaces and blank lines that GitHub closes up', () => {
    expect(plainWords('  a  b\t c \r\n    d\n\n\n\n\ne  ')).toBe('a b c\nd\n\ne');
  });
});

/**
 * Each of these was drawn by GitHub's own renderer (POST /markdown, 21 Dec 2026) as the typed words and
 * nothing else. `~` stands for the zero-width joiner, which draws nothing.
 */
describe('the words on GitHub', () => {
  it.each([
    ['mention no one, however the @ is typed', '@octocat &#64;octocat &commat;octocat', '@~octocat \\&#~64;octocat \\&commat;octocat'],
    ['land on no other issue', '#12 GH-12 octocat/hello-world#1', '#~12 GH-~12 octocat/hello-world#~1'],
    ['keep a GitHub link as words', 'https://github.com/o/r/issues/1', 'https:~//github.com/o/r/issues/~1'],
    ['keep any link as words', 'www.example.com http://example.com/a_b', 'www~.example.com http:~//example.com/a\\_b'],
    ['turn no code into a picture', ':bug: at 10:30', ':~bug: at 10:30'],
    ['turn no price into maths', 'from $x$ to $120', 'from ~$x~$ to ~$120'],
    ['cut no long number short', '8a70d35ab', '8a70d3~5ab'],
    ['start no HTML', '<b>x</b> <!-- y -->', '\\<b>x\\</b> \\<!-- y -->'],
    ['hide no link behind other words', '[x](y) ![p](q)', '\\[x\\](y) !\\[p\\](q)'],
    ['lose no star, line or tick', '*a* _b_ `c`', '\\*a\\* \\_b\\_ \\`c\\`'],
    ['start no heading, list, quote or line', '# a\n- b\n+ c\n> d\n1. e\n2) f\n---\n===', '#~ a\n\\- b\n\\+ c\n\\> d\n1\\. e\n2\\) f\n\\---\n\\==='],
    ['start no table', 'a | b\n--- | ---', 'a \\| b\n\\--- \\| ---'],
    ['keep a typed backslash', 'C:\\me', 'C:\\\\me'],
    ['read as typed when nothing is special', 'At 8am it still says Friday\'s close (why?).', 'At 8am it still says Friday\'s close (why?).'],
  ])('%s', (_what, typed, sent) => {
    expect(forGitHubIssue(typed)).toBe(sent.replace(/~/g, '\u200d'));
  });

  it('strike nothing out', () => {
    expect(forGitHubIssue('~~gone~~')).toBe('\\~\\~gone\\~\\~');
  });

  // GitHub links a commit's number only when it stands alone. Checked against its own renderer, 24 Dec 2026.
  it.each(['I have feedback', 'Feedback: thanks for reading the feedback', 'x8a70d35ab', '8a70d35abz'])('leave letters inside a longer word whole: %s', (typed) => {
    expect(forGitHubIssue(typed)).toBe(typed);
  });

  it.each([
    ['in brackets', '(8a70d35ab)', '(8a70d3~5ab)'],
    ['at the end of a sentence', 'It broke at 8a70d35ab.', 'It broke at 8a70d3~5ab.'],
    ['after a colon', 'commit:8a70d35ab', 'commit:8a70d3~5ab'],
    ['in a word that could be one', 'defaced', 'deface~d'],
  ])('still cut no long number short %s', (_where, typed, sent) => {
    expect(forGitHubIssue(typed)).toBe(sent.replace(/~/g, '\u200d'));
  });

  it('give every kind a title whose first word can be searched for', () => {
    expect(gitHubIssueBody('other', 'I have feedback on the radar').title).toBe('💬 Feedback: I have feedback on the radar');
    expect(gitHubIssueBody('idea', 'x').title).not.toContain('\u200d');
    expect(gitHubIssueBody('bug', 'x').title).not.toContain('\u200d');
  });

  it('are left alone in the title too, where no backslash is drawn', () => {
    expect(gitHubIssueBody('bug', '@octocat :bug: *now*').title).toBe('🐞 Bug: @\u200doctocat :\u200dbug: *now*');
  });
});
