/**
 * "Your feedback" from the server: what a signed-in reader posts is on their account and comes back with
 * its state, a database without migration 123 loses nothing, and a guest's numbers are read the same way.
 */
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb, type FakeDb } from '@/lib/changes/__tests__/fake-db';
import { resetCacheForTests } from '@/lib/cache';
import type { MineAnswer, RaisedIssue } from '@/lib/feedback/raised';
import { resetRateLimits } from '@/lib/ratelimit';

let db: FakeDb | null;
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => db?.client ?? null }));

import { POST } from '@/app/api/feedback/route';
import { DELETE, GET } from '../route';

let nextNumber: number;
let issues: Record<string, { state: string; stateReason?: string; createdAt: string } | null>;
let graphql: () => Response;
const asked: string[] = [];

beforeEach(() => {
  resetRateLimits();
  resetCacheForTests();
  for (const name of ['UPSTASH_REDIS_REST_URL', 'KV_REST_API_URL', 'SLACK_FEEDBACK_WEBHOOK_URL', 'SLACK_FEEDBACK_BOT_TOKEN']) vi.stubEnv(name, '');
  vi.stubEnv('GITHUB_FEEDBACK_TOKEN', 'secret-token');
  vi.stubEnv('GITHUB_FEEDBACK_REPO', 'owner/repo');
  db = fakeDb('u1');
  nextNumber = 12;
  issues = { i12: { state: 'OPEN', createdAt: '2026-12-21T04:00:00Z' } };
  graphql = () => new Response(JSON.stringify({ data: { repository: issues } }));
  asked.length = 0;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    if (url.endsWith('/graphql')) {
      asked.push((JSON.parse(String(init.body)) as { query: string }).query);
      return graphql();
    }
    const number = nextNumber++;
    return new Response(JSON.stringify({ number, html_url: `https://github.com/owner/repo/issues/${number}`, created_at: '2026-12-21T04:00:00Z' }), { status: 201 });
  }));
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const post = async (message: string, address = '10.0.0.1') => {
  const res = await POST(new NextRequest('https://lyra.test/api/feedback', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-real-ip': address }, body: JSON.stringify({ type: 'bug', message, agreedPublic: true }),
  }));
  return { status: res.status, ...((await res.json()) as { error?: string; keep?: RaisedIssue | null }) };
};
const remove = async (body: unknown) => (await DELETE(new NextRequest('https://lyra.test/api/feedback/mine', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }))).status;
const mine = async (query = '') => {
  const res = await GET(new NextRequest(`https://lyra.test/api/feedback/mine${query}`));
  return { status: res.status, ...((await res.json()) as MineAnswer) };
};
const row = { number: 12, url: 'https://github.com/owner/repo/issues/12', kind: 'bug', title: 'The chart is blank', at: '2026-12-21T04:00:00Z' };

describe('a signed-in reader', () => {
  it('finds what they posted with its state, and the row holds no more than the public issue does', async () => {
    expect((await post('The chart is blank')).keep).toBeNull();
    expect(db!.tables.feedback_issues).toEqual([
      expect.objectContaining({ user_id: 'u1', issue_number: 12, url: row.url, kind: 'bug', title: row.title, created_at: row.at }),
    ]);
    expect(await mine()).toMatchObject({ status: 200, ok: true, raised: [row], states: { 12: { state: 'open', at: row.at } }, readAt: expect.any(String) });
  });

  it('never sees another account\'s', async () => {
    await post('The chart is blank');
    db = fakeDb('u2', db!.tables);
    expect((await mine()).raised).toEqual([]);
  });

  it('loses nothing before migration 123: the row goes to their device and the list still answers', async () => {
    db!.missing.add('feedback_issues');
    expect((await post('The chart is blank')).keep).toEqual(row);
    expect(await mine('?numbers=12')).toMatchObject({ status: 200, raised: [], states: { 12: { state: 'open' } } });
  });

  it('stops at twenty a day from any address, without spending the guests\' share', async () => {
    for (let n = 1; n <= 20; n += 1) expect((await post(`note ${n}`, `10.0.0.${n}`)).status).toBe(200);
    expect(await post('note 21', '10.0.0.21')).toMatchObject({ status: 429, error: 'Daily feedback limit reached - thank you, please try again tomorrow.' });
    db = null;
    expect((await post('a guest', '10.0.0.22')).status).toBe(200);
  });
});

describe('everyone together', () => {
  it('stops at sixty a day, and guests can never use the last twenty', async () => {
    db = null;
    for (let n = 1; n <= 40; n += 1) expect((await post(`guest ${n}`, `10.1.0.${n}`)).status).toBe(200);
    expect((await post('guest 41', '10.1.0.41')).status).toBe(429);
    for (let n = 1; n <= 20; n += 1) {
      db = fakeDb(`reader-${n}`);
      expect((await post(`reader ${n}`, `10.2.0.${n}`)).status).toBe(200);
    }
    db = fakeDb('reader-21');
    expect(await post('reader 21', '10.2.0.21')).toMatchObject({ status: 429, error: 'Lyra has posted as many as it can today, so please try again tomorrow.' });
    expect(nextNumber).toBe(12 + 60);
  });
});

describe('where each issue stands', () => {
  beforeEach(() => { db = null; });

  it('is read for a guest\'s own numbers, in one request, once a minute', async () => {
    issues = { i12: { state: 'CLOSED', stateReason: 'COMPLETED', createdAt: '2026-12-21T04:00:00Z' }, i13: { state: 'CLOSED', stateReason: 'NOT_PLANNED', createdAt: '2026-12-21T05:00:00Z' }, i15: null };
    graphql = () => new Response(JSON.stringify({ data: { repository: issues }, errors: [{ type: 'NOT_FOUND' }] }));
    const answer = await mine('?numbers=15,13,12');
    expect(answer.states).toEqual({
      12: { state: 'closed', at: '2026-12-21T04:00:00Z' }, 13: { state: 'not_planned', at: '2026-12-21T05:00:00Z' }, 15: { state: 'missing', at: null },
    });
    await mine('?numbers=12,13,15');
    expect(asked).toHaveLength(1);
  });

  it.each([
    ['refuses', () => new Response('Bad credentials', { status: 401 })],
    ['cannot see the repository', () => new Response(JSON.stringify({ data: { repository: null }, errors: [{ type: 'NOT_FOUND' }] }))],
    ['answers with an error', () => new Response(JSON.stringify({ data: { repository: { i12: null } }, errors: [{ type: 'RATE_LIMITED' }] }))],
  ])('is left unsaid when GitHub %s', async (_what, reply) => {
    graphql = reply;
    expect(await mine('?numbers=12')).toMatchObject({ status: 200, ok: true, states: {}, readAt: null });
  });

  it('is not asked with issues switched off, or with no numbers', async () => {
    await mine();
    vi.stubEnv('GITHUB_FEEDBACK_TOKEN', '');
    expect(await mine('?numbers=12')).toMatchObject({ states: {}, readAt: null });
    expect(asked).toHaveLength(0);
  });
});

describe('Remove from this list', () => {
  const row = (user: string, number: number) => ({ user_id: user, issue_number: number, url: `https://github.com/owner/repo/issues/${number}`, kind: 'bug', title: `Post ${number}`, created_at: '2026-12-21T04:00:00Z' });
  const url = row('u1', 12).url;
  beforeEach(() => {
    db!.tables.feedback_issues = [row('u1', 12), row('u1', 13), row('u2', 12)];
  });

  it("takes that one row off the reader's own list, leaves everyone else's, and asks GitHub nothing", async () => {
    expect(await remove({ url })).toBe(200);
    expect(db!.tables.feedback_issues).toEqual([row('u1', 13), row('u2', 12)]);
    expect(fetch).not.toHaveBeenCalled();
    // Asked twice (a lost answer, another tab): it has gone, which is what was asked for.
    expect(await remove({ url })).toBe(200);
  });

  it('says it failed when the database keeps the row without an error, as a refused delete does', async () => {
    db!.undeletable.add('feedback_issues');
    expect(await remove({ url })).toBe(500);
    expect(db!.tables.feedback_issues).toHaveLength(3);
  });

  it('refuses a guest, and anything that is not a link to one issue', async () => {
    for (const body of [null, {}, { url: 12 }, { url: 'https://github.com/owner/repo' }, { url: `${url}/../13` }]) expect(await remove(body)).toBe(400);
    db = null;
    expect(await remove({ url })).toBe(401);
  });
});
