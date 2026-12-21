/** The feedback route: a public issue needs the reader's yes, and the answer never claims more than happened. */
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET, POST } from '@/app/api/feedback/route';
import { resetRateLimits } from '@/lib/ratelimit';

const github = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();

beforeEach(() => {
  resetRateLimits();
  for (const name of ['UPSTASH_REDIS_REST_URL', 'KV_REST_API_URL', 'SLACK_FEEDBACK_WEBHOOK_URL', 'SLACK_FEEDBACK_BOT_TOKEN', 'SLACK_FEEDBACK_CHANNEL', 'GITHUB_FEEDBACK_TOKEN', 'GITHUB_FEEDBACK_REPO']) {
    vi.stubEnv(name, '');
  }
  github.mockReset();
  github.mockImplementation(async () => new Response(JSON.stringify({ number: 12, html_url: 'https://github.com/owner/repo/issues/12' }), { status: 201 }));
  vi.stubGlobal('fetch', github);
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const switchOn = () => {
  vi.stubEnv('GITHUB_FEEDBACK_TOKEN', 'secret-token');
  vi.stubEnv('GITHUB_FEEDBACK_REPO', 'owner/repo');
};
const post = async (body: object, headers: Record<string, string> = { 'Content-Type': 'application/json' }) => {
  const res = await POST(new NextRequest('https://lyra.test/api/feedback', { method: 'POST', headers, body: JSON.stringify(body) }));
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
};

describe('GET /api/feedback', () => {
  it('says issues are off until both names are set', async () => {
    expect(await GET().json()).toEqual({ ok: true, publicRepo: null, privateContact: false });
    vi.stubEnv('GITHUB_FEEDBACK_REPO', 'owner/repo');
    expect(await GET().json()).toMatchObject({ publicRepo: null });
  });

  it('names the public repository, never the token', async () => {
    switchOn();
    const text = JSON.stringify(await GET().json());
    expect(JSON.parse(text)).toMatchObject({ publicRepo: 'owner/repo' });
    expect(text).not.toContain('secret-token');
  });
});

describe('POST /api/feedback', () => {
  it('gives back the issue number and link', async () => {
    switchOn();
    expect(await post({ type: 'bug', message: 'blank chart', agreedPublic: true })).toEqual({
      status: 200,
      body: { ok: true, filed: true, url: 'https://github.com/owner/repo/issues/12', issue: { number: 12, url: 'https://github.com/owner/repo/issues/12' } },
    });
  });

  it('files nothing public without the yes: the star rating, or a tab opened before the switch', async () => {
    switchOn();
    for (const agreedPublic of [undefined, false, 'true', 1]) {
      expect((await post({ type: 'other', message: '2-week rating: 2/5 stars.', agreedPublic })).body).toMatchObject({ filed: false, issue: null });
    }
    expect(github).not.toHaveBeenCalled();
  });

  it('files nothing public for a page on another site, which cannot send JSON here', async () => {
    switchOn();
    expect((await post({ message: 'spam', agreedPublic: true }, { 'Content-Type': 'text/plain' })).body).toMatchObject({ filed: false, issue: null });
    expect(github).not.toHaveBeenCalled();
  });

  it('says nothing was posted when GitHub refuses', async () => {
    switchOn();
    github.mockImplementation(async () => new Response('Bad credentials', { status: 401 }));
    expect(await post({ message: 'hello', agreedPublic: true })).toEqual({
      status: 502,
      body: { ok: false, filed: false, issue: null, unsure: false, error: 'GitHub did not take it, so nothing was posted.' },
    });
  });

  it('says it cannot tell when GitHub never answers', async () => {
    switchOn();
    github.mockImplementation(async (_url, init) => {
      if (init.method === 'POST') throw new Error('timed out');
      return new Response('[]');
    });
    expect(await post({ message: 'hello', agreedPublic: true })).toEqual({
      status: 502,
      body: { ok: false, filed: false, issue: null, unsure: true, error: "GitHub did not answer, so Lyra can't tell whether it was posted." },
    });
  });

  it('asks for a message when what was sent would show as nothing', async () => {
    switchOn();
    expect(await post({ message: ' \u200b\u2060 ', agreedPublic: true })).toMatchObject({ status: 400, body: { error: 'Please enter a message.' } });
    expect(github).not.toHaveBeenCalled();
  });

  it('stops at five a minute and says so, before GitHub is asked', async () => {
    switchOn();
    for (let i = 0; i < 5; i += 1) await post({ message: `note ${i}`, agreedPublic: true });
    const sixth = await post({ message: 'note 6', agreedPublic: true });
    expect(sixth.status).toBe(429);
    expect(sixth.body.error).toBe('Too many submissions - wait a minute and try again.');
    expect(github).toHaveBeenCalledTimes(5);
  });

  it('with neither name set answers as it always has', async () => {
    expect(await post({ message: 'hello' })).toEqual({ status: 200, body: { ok: true, filed: false, url: null, issue: null } });
    expect(github).not.toHaveBeenCalled();
  });
});

describe('everyone together', () => {
  const from = (n: number) => ({ 'Content-Type': 'application/json', 'x-forwarded-for': `10.1.${Math.floor(n / 200)}.${n % 200}` });

  it('opens sixty public issues a day and no more, whatever address they come from', async () => {
    switchOn();
    for (let n = 1; n <= 60; n += 1) expect((await post({ message: `idea ${n}`, agreedPublic: true }, from(n))).status).toBe(200);
    expect(github).toHaveBeenCalledTimes(60);
    expect(await post({ message: 'one more', agreedPublic: true }, from(61))).toEqual({
      status: 429,
      body: { ok: false, error: 'Lyra has posted as many as it can today, so please try again tomorrow.' },
    });
    expect(github).toHaveBeenCalledTimes(60);
    // What is not posted publicly is not counted, and still arrives.
    expect((await post({ message: 'Rated 5 stars' }, from(62))).status).toBe(200);
    expect(github).toHaveBeenCalledTimes(60);
  });

  it('counts nothing while issues are off', async () => {
    for (let n = 1; n <= 61; n += 1) await post({ message: `note ${n}`, agreedPublic: true }, from(n));
    switchOn();
    expect((await post({ message: 'the first public one', agreedPublic: true }, from(70))).status).toBe(200);
  });
});
