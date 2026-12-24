// @vitest-environment node
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { openPageThatBreaks, visits, type sentryBuild } from '../../../tests/setup/sentry-on-the-server';

const build = vi.hoisted(() => ({ current: null as ReturnType<typeof sentryBuild> | null }));
vi.mock('@sentry/nextjs', async () => (build.current = (await import('../../../tests/setup/sentry-on-the-server')).sentryBuild('server')));

/** The commit id, set on GitHub and where Lyra is deployed: with it, Sentry also counts the requests each minute. */
const release = process.env.GITHUB_SHA || process.env.VERCEL_GIT_COMMIT_SHA;
let counted = 0;

describe('a page that breaks on the server', () => {
  beforeAll(async () => {
    vi.stubEnv('SENTRY_DSN', 'https://key@sentry.example/1');
    vi.stubEnv('NEXT_RUNTIME', 'nodejs');
    await import('../../../sentry.server.config');
  });

  it.each(visits)('%s, is reported with what broke and the kind of page, and nothing else', async (how, visit) => {
    const { reports, received } = await openPageThatBreaks(build.current!, visit, `it broke ${how}`);
    expect(reports.find((one) => one.type === 'event')?.body).toContain(`it broke ${how}`);
    if (!visit.middleware) expect(reports.find((one) => one.type === 'transaction')?.body).toContain(visit.pattern);
    for (const { header, body } of reports) {
      expect(JSON.stringify(header) + body).not.toContain('QZXW');
      expect(JSON.stringify(header)).not.toContain('tickers');
    }
    for (const { type, header } of reports.filter((one) => one.type !== 'sessions')) {
      expect(['event', 'transaction']).toContain(type);
      expect(header.trace?.trace_id).toBeTruthy();
      expect(header.trace).not.toHaveProperty('transaction');
    }
    // The count of requests is numbers, the release and the environment, and says nothing about a page.
    for (const count of reports.filter((one) => one.type === 'sessions')) {
      counted += 1;
      expect(count.body).not.toContain('tickers');
      expect(Object.keys(count.header).sort()).toEqual(['sdk', 'sent_at']);
      const minute = { started: expect.stringMatching(/^[\dT:.-]+Z$/), exited: expect.any(Number), errored: expect.any(Number), crashed: expect.any(Number) };
      const { aggregates, ...more } = JSON.parse(count.body) as { aggregates: object[] };
      expect(aggregates).toEqual(aggregates.map(() => minute));
      expect(more).toEqual({ attrs: { release, environment: expect.any(String) } });
    }
    // The service the page called was reached, and was told nothing about the page.
    expect(received.host).toBeTruthy();
    expect(received).not.toHaveProperty('baggage');
    expect(received).not.toHaveProperty('sentry-trace');
  });

  it('sends that count only where the commit is known', () => {
    expect(counted > 0).toBe(Boolean(release));
  });
});
