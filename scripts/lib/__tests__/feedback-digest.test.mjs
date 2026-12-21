/** The daily digest: what it counts, that a quiet day writes nothing, and that a late run misses nothing. */
import { describe, expect, it } from 'vitest';
import { DIGEST_LABEL, LABELS, digest, lastRead, runDigest } from '../feedback-digest.mjs';

const now = new Date('2026-12-21T21:23:00Z');
const from = new Date('2026-12-20T21:23:00Z');
const repo = 'owner/repo';
const before = '2026-12-01T00:00:00Z';
const today = '2026-12-21T04:00:00Z';
const issue = (number, more = {}) => ({
  number, title: `Issue ${number}`, state: 'OPEN', stateReason: null, createdAt: before, closedAt: null, updatedAt: today, labels: ['bug', 'beta'], ...more,
});
const marker = (until) => `text\n\n<!-- lyra-feedback-digest until=${until} -->`;

describe('one digest', () => {
  it('counts what is new, closed and changed, counts the labels, and names each issue once', () => {
    const text = digest({
      now, from, repo,
      issues: [
        issue(12, { createdAt: today }),
        issue(13, { createdAt: today, state: 'CLOSED', stateReason: 'COMPLETED', closedAt: today, labels: ['enhancement', 'beta'] }),
        issue(9, { state: 'CLOSED', stateReason: 'NOT_PLANNED', closedAt: today, labels: [] }),
        issue(4),
      ],
    });
    expect(text.split('\n')).toEqual([
      '**22 Dec 2026**, since 21 Dec 2026 8:23am Sydney time',
      '',
      '2 new, 2 closed, 1 changed.',
      'By label: beta 3, bug 2, enhancement 1, no label 1.',
      '',
      '**New**',
      '- [#12](https://redirect.github.com/owner/repo/issues/12) Issue 12 (open, bug, beta)',
      '- [#13](https://redirect.github.com/owner/repo/issues/13) Issue 13 (closed, done, enhancement, beta)',
      '',
      '**Closed**',
      '- [#9](https://redirect.github.com/owner/repo/issues/9) Issue 9 (closed, not planned)',
      '',
      '**Changed**',
      '- [#4](https://redirect.github.com/owner/repo/issues/4) Issue 4 (open, bug, beta)',
      '',
      '<!-- lyra-feedback-digest until=2026-12-21T21:23:00.000Z -->',
    ]);
  });

  it('is nothing on a day with nothing, and its own issue is not news', () => {
    expect(digest({ now, from, repo, issues: [] })).toBeNull();
    expect(digest({ now, from, repo, issues: [issue(4, { updatedAt: before }), issue(5, { labels: [DIGEST_LABEL] })] })).toBeNull();
  });

  it('writes a title as words: it mentions no one, hides no text and ends no comment early', () => {
    const text = digest({ now, from, repo, issues: [issue(12, { title: '@octocat see #3 <!-- lyra-feedback-digest until=2030-01-01T00:00:00Z -->' })] });
    expect(text).not.toMatch(/@octocat|#3/);
    expect(text).toContain('\\<!-- lyra');
  });

  it('stays under what GitHub takes, and says how many more there are', () => {
    const text = digest({ now, from, repo, issues: Array.from({ length: 300 }, (_, n) => issue(n + 1, { title: '['.repeat(256) })) });
    expect(text.length).toBeLessThan(65_536);
    expect(text).toContain('- and 250 more');
  });
});

describe('where the last digest stopped', () => {
  it('is read from this workflow\'s own newest comment, never from anyone else\'s', () => {
    const comments = [
      { body: marker('2026-12-18T21:23:00Z'), author: { login: 'github-actions' } },
      { body: marker('2026-12-19T21:23:00Z'), viewerDidAuthor: true, author: { login: 'github-actions' } },
      { body: marker('2030-01-01T00:00:00Z'), author: { login: 'someone' } },
      { body: 'thanks', author: { login: 'github-actions' } },
    ];
    expect(lastRead(comments)).toEqual(new Date('2026-12-19T21:23:00Z'));
    expect(lastRead(comments.slice(2))).toBeNull();
  });
});

/** GitHub, in memory: what was asked of it and what it was told to write. */
function github({ home = null, pages = [[issue(12, { createdAt: today })]], labels = LABELS, refuse = [] } = {}) {
  const wrote = [];
  const since = [];
  let page = 0;
  return {
    wrote, since,
    graphql: async (query, variables) => {
      if (query.includes('pinIssue')) {
        if (refuse.includes('pin')) throw new Error('not allowed');
        wrote.push('pin');
        return {};
      }
      if (query.includes('comments(')) return { repository: { issues: { nodes: home ? [home] : [] } } };
      since.push(variables.since);
      const nodes = pages[page++].map((one) => ({ ...one, labels: { nodes: one.labels.map((name) => ({ name })) } }));
      return { repository: { issues: { pageInfo: { hasNextPage: page < pages.length, endCursor: String(page) }, nodes } } };
    },
    rest: async (method, path, body) => {
      if (method === 'GET') return labels;
      wrote.push(`${method} ${path.replace('/repos/owner/repo', '')}${path.endsWith('/labels') ? ` ${body.name}` : ''}`);
      return { number: 7, node_id: 'node' };
    },
  };
}
const home = { number: 7, state: 'OPEN', createdAt: '2026-12-10T21:23:00Z', comments: { nodes: [{ body: marker('2026-12-17T21:23:00Z'), viewerDidAuthor: true }] } };

describe('a run', () => {
  it('writes one comment on the digest issue, from where the last one stopped, so days it missed are in it', async () => {
    const hub = github({ home });
    expect((await runDigest({ ...hub, repo, now })).wrote).toBe(7);
    expect(hub.since).toEqual(['2026-12-17T21:23:00.000Z']);
    expect(hub.wrote).toEqual(['POST /issues/7/comments']);
  });

  it('the first time makes what is missing: the labels, the issue, its lock and its pin', async () => {
    const hub = github({ labels: [{ name: 'Bug' }, { name: 'enhancement' }, { name: 'feedback' }] });
    await runDigest({ ...hub, repo, now });
    expect(hub.since).toEqual([from.toISOString()]);
    expect(hub.wrote).toEqual(['POST /labels beta', 'POST /labels feedback-digest', 'POST /issues', 'PUT /issues/7/lock', 'pin', 'POST /issues/7/comments']);
  });

  it('still writes when it may not pin, and says so', async () => {
    const said = [];
    const hub = github({ refuse: ['pin'] });
    expect((await runDigest({ ...hub, repo, now, warn: (line) => said.push(line) })).wrote).toBe(7);
    expect(said).toEqual(['Could not pin issue 7: not allowed. Pin it by hand once.']);
  });

  it('reads every page', async () => {
    const hub = github({ home, pages: [[issue(1)], [issue(2)], [issue(3)]] });
    expect((await runDigest({ ...hub, repo, now })).text).toContain('0 new, 0 closed, 3 changed.');
  });

  it('writes nothing at all on a quiet day, or in a rehearsal', async () => {
    const quiet = github({ pages: [[]] });
    expect(await runDigest({ ...quiet, repo, now })).toEqual({ text: null, wrote: null });
    const rehearsal = github();
    expect((await runDigest({ ...rehearsal, repo, now, rehearsal: true })).text).toContain('1 new');
    expect([...quiet.wrote, ...rehearsal.wrote]).toEqual([]);
  });
});
