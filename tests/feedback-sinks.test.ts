import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { coerceFeedbackType, deliverFeedback } from '@/lib/feedback';
import { gitHubIssueBody } from '@/lib/feedback/issue';

const ENV_KEYS = [
  'GITHUB_FEEDBACK_TOKEN',
  'GITHUB_FEEDBACK_REPO',
  'SLACK_FEEDBACK_WEBHOOK_URL',
  'SLACK_FEEDBACK_BOT_TOKEN',
  'SLACK_FEEDBACK_CHANNEL',
] as const;

const item = { type: 'bug' as const, message: 'The radar chart is blank on Safari', email: 'a@b.co', agreedPublic: true };

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  for (const k of ENV_KEYS) delete process.env[k];
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('coerceFeedbackType', () => {
  it('maps unknown values to idea and passes known types through', () => {
    expect(coerceFeedbackType('bug')).toBe('bug');
    expect(coerceFeedbackType('other')).toBe('other');
    expect(coerceFeedbackType('idea')).toBe('idea');
    expect(coerceFeedbackType(undefined)).toBe('idea');
    expect(coerceFeedbackType('nonsense')).toBe('idea');
  });
});

describe('deliverFeedback', () => {
  it('log-only when no sink is configured - never throws, never fetches', async () => {
    const result = await deliverFeedback(item);
    expect(result).toEqual({ filed: false, issue: null, unsure: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('files a GitHub issue when the GitHub sink is configured', async () => {
    process.env.GITHUB_FEEDBACK_TOKEN = 't';
    process.env.GITHUB_FEEDBACK_REPO = 'owner/repo';
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ number: 1, html_url: 'https://github.com/owner/repo/issues/1', created_at: '2026-12-21T04:00:00Z' }), { status: 201 })
    );

    const result = await deliverFeedback(item);
    expect(result).toEqual({ filed: true, issue: { number: 1, url: 'https://github.com/owner/repo/issues/1', at: '2026-12-21T04:00:00Z' }, unsure: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.github.com/repos/owner/repo/issues');
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body.labels).toEqual(['bug', 'beta']);
    expect(body.title).toContain('Bug');
  });

  it('posts to a Slack webhook when configured, and includes the issue link when both sinks land', async () => {
    process.env.GITHUB_FEEDBACK_TOKEN = 't';
    process.env.GITHUB_FEEDBACK_REPO = 'owner/repo';
    process.env.SLACK_FEEDBACK_WEBHOOK_URL = 'https://hooks.slack.com/services/x/y/z';
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ number: 2, html_url: 'https://github.com/owner/repo/issues/2' }), { status: 201 })
      )
      .mockResolvedValueOnce(new Response('ok', { status: 200 }));

    const result = await deliverFeedback(item);
    expect(result.filed).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [slackUrl, slackInit] = fetchMock.mock.calls[1];
    expect(slackUrl).toBe('https://hooks.slack.com/services/x/y/z');
    const slackBody = JSON.parse((slackInit as RequestInit).body as string);
    expect(slackBody.text).toContain('The radar chart is blank on Safari');
    expect(slackBody.text).toContain('https://github.com/owner/repo/issues/2');
    // Header is shortcode + plain word - the literal emoji lives only in GitHub titles,
    // otherwise Slack shows the icon twice.
    expect(slackBody.text.startsWith(':beetle: *Bug* via in-app feedback')).toBe(true);
    expect(slackBody.text).not.toContain('🐞');
  });

  it('posts via chat.postMessage when a bot token + channel are configured', async () => {
    process.env.SLACK_FEEDBACK_BOT_TOKEN = 'xoxb-test';
    process.env.SLACK_FEEDBACK_CHANNEL = 'C0BH9L1M6KZ';
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));

    const result = await deliverFeedback(item);
    expect(result).toEqual({ filed: true, issue: null, unsure: false });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://slack.com/api/chat.postMessage');
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body.channel).toBe('C0BH9L1M6KZ');
    expect((init as RequestInit).headers).toMatchObject({ Authorization: 'Bearer xoxb-test' });
  });

  it('still files when one sink fails - sinks are independent', async () => {
    process.env.GITHUB_FEEDBACK_TOKEN = 't';
    process.env.GITHUB_FEEDBACK_REPO = 'owner/repo';
    process.env.SLACK_FEEDBACK_WEBHOOK_URL = 'https://hooks.slack.com/services/x/y/z';
    fetchMock
      .mockResolvedValueOnce(new Response('nope', { status: 401 }))
      .mockResolvedValueOnce(new Response('ok', { status: 200 }));

    const result = await deliverFeedback(item);
    expect(result).toEqual({ filed: true, issue: null, unsure: false });
  });

  it('reports filed=false when every configured sink errors', async () => {
    process.env.SLACK_FEEDBACK_WEBHOOK_URL = 'https://hooks.slack.com/services/x/y/z';
    fetchMock.mockRejectedValueOnce(new Error('network down'));

    const result = await deliverFeedback(item);
    expect(result).toEqual({ filed: false, issue: null, unsure: false });
  });

  describe('when GitHub gives no answer', () => {
    beforeEach(() => {
      process.env.GITHUB_FEEDBACK_TOKEN = 't';
      process.env.GITHUB_FEEDBACK_REPO = 'owner/repo';
    });
    const list = (rows: object[]) => new Response(JSON.stringify(rows), { status: 200 });
    const same = () => ({ number: 9, html_url: 'https://github.com/owner/repo/issues/9', ...gitHubIssueBody(item.type, item.message) });

    it('looks, and finds the issue it had opened', async () => {
      fetchMock.mockRejectedValueOnce(new Error('timed out')).mockResolvedValueOnce(list([{ ...same(), created_at: new Date().toISOString() }]));
      expect(await deliverFeedback(item)).toMatchObject({ filed: true, issue: { number: 9, url: 'https://github.com/owner/repo/issues/9' }, unsure: false });
      expect(fetchMock.mock.calls.filter(([, init]) => (init as RequestInit).method === 'POST')).toHaveLength(1);
    });

    it('does not take an old issue with the same words for it, and still cannot tell', async () => {
      fetchMock.mockRejectedValueOnce(new Error('timed out')).mockResolvedValueOnce(list([{ ...same(), created_at: '2026-01-01T00:00:00Z' }]));
      expect(await deliverFeedback(item)).toEqual({ filed: false, issue: null, unsure: true });
    });

    it.each([
      ['a timeout', () => Promise.reject(new Error('timed out'))],
      ['a GitHub fault', () => Promise.resolve(new Response('Bad gateway', { status: 502 }))],
    ])('never says nothing was posted after %s, even when the issue is not on the list yet', async (_what, answer) => {
      fetchMock.mockImplementationOnce(answer).mockResolvedValueOnce(list([]));
      expect(await deliverFeedback(item)).toEqual({ filed: false, issue: null, unsure: true });
    });

    it('says it cannot tell when it cannot look either', async () => {
      fetchMock.mockRejectedValue(new Error('network down'));
      expect(await deliverFeedback(item)).toEqual({ filed: false, issue: null, unsure: true });
    });

    it('does not look after a plain refusal: nothing was opened', async () => {
      fetchMock.mockResolvedValueOnce(new Response('Bad credentials', { status: 401 }));
      expect(await deliverFeedback(item)).toEqual({ filed: false, issue: null, unsure: false });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });
});
