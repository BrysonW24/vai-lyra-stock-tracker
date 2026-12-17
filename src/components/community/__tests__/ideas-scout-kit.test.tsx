// @vitest-environment jsdom
/**
 * The Ideas and Scout tabs in the kit look: every state is drawn, a failed read never reads as an empty
 * list, the stale notice carries the real last-run time, and nothing is under 12px or 44px on touch.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IdeasBoard } from '@/components/community/IdeasBoard';
import { ScoutFeed } from '@/components/community/ScoutFeed';
import { ScoutProposals } from '@/components/community/ScoutProposals';
import { agoWords } from '@/components/community/CommunityKit';

vi.mock('@/lib/community', () => ({
  communityApiBase: () => '',
  communityStoredKey: () => null,
  communityParticipantKey: async () => 'key',
  forgetCommunityKey: () => {},
}));

type Reply = { status?: number; body: unknown } | 'reject';
let replies: Record<string, Reply> = {};
const calls: Array<{ url: string; method: string }> = [];
beforeEach(() => {
  replies = {};
  calls.length = 0;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), method: init?.method ?? 'GET' });
    const key = Object.keys(replies).find((k) => String(url).includes(k));
    const reply = key ? replies[key] : { body: { ok: true } };
    if (reply === 'reject') throw new Error('offline');
    return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200 });
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const idea = (extra: Record<string, unknown> = {}) => ({
  id: 'i1', title: 'Weekly summary by email', description: 'One short email on Sunday.', status: 'planned', voteCount: 41, createdAt: '2026-12-03T00:00:00Z', voted: true, ...extra,
});
const scoutIdea = (extra: Record<string, unknown> = {}) => ({
  ...idea({ id: 's1', title: 'Grid batteries', description: 'Stories keep coming up.', status: 'open', voted: false, voteCount: 3 }),
  origin: 'scout', kind: 'vertical', confidence: 72,
  evidence: [{ title: 'Storage tender doubles', url: 'https://example.com/a', sourceName: 'Example Wire', publishedAt: '2026-12-14T00:00:00Z' }],
  ...extra,
});
const sizes = (root: Element) => [...root.querySelectorAll('[class]')].flatMap((el) => (el.getAttribute('class') ?? '').split(/\s+/).filter((c) => /^text-\[(?:[0-9]|1[01])(?:\.\d+)?px\]$/.test(c)));

describe('Ideas', () => {
  it('draws the list with the vote already cast, the status tag and the 52px vote button', async () => {
    replies['/api/community/ideas'] = { body: { ok: true, ideas: [idea(), idea({ id: 'i2', title: 'Larger text', status: 'open', voted: false, voteCount: 2 })] } };
    const { container } = render(<IdeasBoard />);
    expect(await screen.findByText('Weekly summary by email')).toBeTruthy();
    expect(screen.getByText('Planned')).toBeTruthy();
    expect(screen.getByText('Open')).toBeTruthy();
    expect(screen.getByText('2 ideas · most wanted first')).toBeTruthy();
    const voted = screen.getByRole('button', { name: 'Remove your vote (41)' });
    expect(voted.getAttribute('aria-pressed')).toBe('true');
    expect(voted.className).toContain('min-h-[52px]');
    expect(screen.getByRole('button', { name: 'Upvote (2)' }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByRole('button', { name: 'Add an idea' }).className).toContain('min-h-11');
    expect(sizes(container)).toEqual([]);
  });

  it('opens the form when there are no ideas, and says so', async () => {
    replies['/api/community/ideas'] = { body: { ok: true, ideas: [] } };
    render(<IdeasBoard />);
    expect(await screen.findByText('No ideas yet - be the first to add one.')).toBeTruthy();
    expect(screen.getByPlaceholderText('A short title for your idea')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Post idea' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add an idea' })).toBeNull();
  });

  it('says a failed read failed, and never "No ideas yet"', async () => {
    replies['/api/community/ideas'] = { status: 500, body: { ok: false, error: 'The board is down.' } };
    render(<IdeasBoard />);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText('The board is down.')).toBeTruthy();
    expect(screen.queryByText(/No ideas yet/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Post idea' })).toBeNull();
  });

  it('says an unreachable board is unreachable, never "No ideas yet"', async () => {
    replies['/api/community/ideas'] = 'reject';
    render(<IdeasBoard />);
    expect(await screen.findByText('Could not reach the ideas board.')).toBeTruthy();
    expect(screen.queryByText(/No ideas yet/)).toBeNull();
  });

  it('shows a refused post, and keeps what was typed', async () => {
    replies['/api/community/ideas'] = { body: { ok: true, ideas: [idea()] } };
    render(<IdeasBoard />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add an idea' }));
    fireEvent.change(screen.getByPlaceholderText('A short title for your idea'), { target: { value: 'A good idea' } });
    replies['/api/community/ideas'] = { status: 429, body: { ok: false, error: 'You are posting too fast.' } };
    fireEvent.click(screen.getByRole('button', { name: 'Post idea' }));
    expect(await screen.findByText('You are posting too fast.')).toBeTruthy();
    expect((screen.getByPlaceholderText('A short title for your idea') as HTMLInputElement).value).toBe('A good idea');
  });

  it('shows the maintainer\'s status buttons only to a maintainer', async () => {
    replies['/api/community/ideas'] = { body: { ok: true, maintainer: true, ideas: [idea()] } };
    render(<IdeasBoard />);
    await screen.findByText('Weekly summary by email');
    expect(screen.getByRole('group', { name: 'Set the status' })).toBeTruthy();
    cleanup();
    replies['/api/community/ideas'] = { body: { ok: true, ideas: [idea()] } };
    render(<IdeasBoard />);
    await screen.findByText('Weekly summary by email');
    expect(screen.queryByRole('group', { name: 'Set the status' })).toBeNull();
  });
});

describe('Scout: what the scout saw', () => {
  const run = (runAt: string) => ({ runAt, itemsFetched: 214, itemsUnmapped: 31, ideasFiled: 0, sourcesActive: 9, sourcesGated: 0, windowSaturated: false, themeCounts: {}, drumbeats: [] });

  it('says a failed read failed instead of vanishing', async () => {
    replies['/api/scout/feed'] = { status: 500, body: { ok: false } };
    render(<ScoutFeed />);
    expect(await screen.findByText('Could not read what the scout saw.')).toBeTruthy();
  });

  it('says so when the scout has never run', async () => {
    replies['/api/scout/feed'] = { body: { ok: true, run: null, items: [] } };
    render(<ScoutFeed />);
    expect(await screen.findByText('The scout has not recorded a run yet.')).toBeTruthy();
  });

  it('shows the run in a sentence and the real last-run time', async () => {
    const runAt = new Date(Date.now() - 2 * 3_600_000).toISOString();
    replies['/api/scout/feed'] = { body: { ok: true, run: run(runAt), items: [] } };
    render(<ScoutFeed />);
    expect(await screen.findByText('Last run 2 hours ago')).toBeTruthy();
    expect(screen.getByText(/matched nothing Lyra already covers\./)).toBeTruthy();
    expect(screen.queryByText(/has not run for/)).toBeNull();
  });

  it('warns that a stale scout is stale, from the real last run', async () => {
    const runAt = new Date(Date.now() - 9 * 86_400_000 - 3_600_000).toISOString();
    replies['/api/scout/feed'] = { body: { ok: true, run: run(runAt), items: [] } };
    const { container } = render(<ScoutFeed />);
    expect(await screen.findByText('The scout has not run for 9 days.')).toBeTruthy();
    expect(screen.getByText('What is below is old.')).toBeTruthy();
    expect(screen.getAllByText('Last run 9 days ago').length).toBeGreaterThan(0);
    expect(sizes(container)).toEqual([]);
  });
});

describe('Scout: proposals', () => {
  it('draws a proposal with its tags, evidence and the 44px AI read button, and runs no read by itself', async () => {
    replies['origin=scout'] = { body: { ok: true, ideas: [scoutIdea()] } };
    const { container } = render(<ScoutProposals />);
    expect(await screen.findByText('Grid batteries')).toBeTruthy();
    expect(screen.getByText('Scout 72')).toBeTruthy();
    expect(screen.getByText('New vertical')).toBeTruthy();
    expect(screen.getByText('1 to review')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Storage tender doubles' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /AI read of this signal/ }).className).toContain('min-h-11');
    expect(calls.some((c) => c.url.includes('/brief'))).toBe(false);
    expect(sizes(container)).toEqual([]);
  });

  it('shows a refused AI read as a note, keeping the card text', async () => {
    replies['origin=scout'] = { body: { ok: true, ideas: [scoutIdea()] } };
    render(<ScoutProposals />);
    replies['/ideas/brief'] = { body: { ok: false } };
    fireEvent.click(await screen.findByRole('button', { name: /AI read of this signal/ }));
    await waitFor(() => expect(screen.getByText(/AI read unavailable right now/)).toBeTruthy());
    expect(screen.getByText('The card keeps its own text.')).toBeTruthy();
    expect(screen.getByText('Stories keep coming up.')).toBeTruthy();
  });

  it('says none right now when there are none, and that it could not read them when it could not', async () => {
    replies['origin=scout'] = { body: { ok: true, ideas: [] } };
    render(<ScoutProposals />);
    expect(await screen.findByText('No proposals right now.')).toBeTruthy();
    cleanup();
    replies['origin=scout'] = 'reject';
    render(<ScoutProposals />);
    expect(await screen.findByText('Could not read the scout proposals.')).toBeTruthy();
    expect(screen.queryByText('No proposals right now.')).toBeNull();
  });
});

describe('agoWords', () => {
  it('speaks in plain words', () => {
    const now = Date.parse('2026-12-18T12:00:00Z');
    expect(agoWords('2026-12-18T11:59:30Z', now)).toBe('just now');
    expect(agoWords('2026-12-18T11:00:00Z', now)).toBe('1 hour ago');
    expect(agoWords('2026-12-16T12:00:00Z', now)).toBe('2 days ago');
    expect(agoWords('2027-01-01T00:00:00Z', now)).toBe('');
  });
});

describe('words a reader can follow', () => {
  it('uses plain words for the drumbeats, saturation and the stop list, with no builder talk', async () => {
    const runAt = new Date().toISOString();
    replies['/api/scout/feed'] = {
      body: {
        ok: true,
        stoplistCount: 3,
        themeTotals: { energy: 4 },
        sourceScores: [{ sourceName: 'Example Wire', accepted: 2, declined: 1 }],
        run: { runAt, itemsFetched: 10, itemsUnmapped: 2, ideasFiled: 0, sourcesActive: 3, sourcesGated: 2, windowSaturated: true, themeCounts: {}, drumbeats: [{ entity: 'Grid batteries', items: 2, sources: 1, needItems: 1, needSources: 1, latest: { title: 'x', url: null } }] },
        items: [{ id: 'a', title: 'A story', url: null, sourceName: 'Example Wire', publishedAt: null, themes: [], unmapped: true }],
      },
    };
    const { container } = render(<ScoutFeed />);
    expect(await screen.findByText('Stories per theme, last 14 nights')).toBeTruthy();
    expect(screen.getByText('Building up, not a proposal yet')).toBeTruthy();
    expect(screen.getByText('Sources, by proposals accepted and declined')).toBeTruthy();
    expect(screen.getByText('3 topics were declined and will not come back.')).toBeTruthy();
    expect(screen.getByText('The scout is holding as many stories as it can.')).toBeTruthy();
    expect(screen.getByText('The oldest unmatched story is being dropped.')).toBeTruthy();
    expect(screen.getByText('2 more sources are waiting on access keys.')).toBeTruthy();
    expect(screen.getByText('no theme yet')).toBeTruthy();
    expect(container.textContent).toContain('to become a proposal');
    expect(container.textContent).not.toMatch(/drumbeat|unmapped|stop-listed|verdict|promot|idea card|vertical/i);
  });

  it('says a planned vertical will be drafted for review, with no PR, session or command on screen', async () => {
    replies['origin=scout'] = { body: { ok: true, ideas: [scoutIdea({ status: 'planned' }), scoutIdea({ id: 's2', title: 'Another', status: 'in_progress' })] } };
    const { container } = render(<ScoutProposals />);
    expect(await screen.findByText('Planned.')).toBeTruthy();
    expect(screen.getByText('It will be drafted for review.')).toBeTruthy();
    expect(screen.getByText('Being drafted for review.')).toBeTruthy();
    expect(container.textContent).not.toMatch(/PR\b|agent session|\/draft-vertical/);
  });
});
