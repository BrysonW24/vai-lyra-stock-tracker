// @vitest-environment node
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { openPageThatBreaks, visits, type sentryBuild } from '../../../tests/setup/sentry-on-the-server';

const build = vi.hoisted(() => ({ current: null as ReturnType<typeof sentryBuild> | null }));
vi.mock('@sentry/nextjs', async () => (build.current = (await import('../../../tests/setup/sentry-on-the-server')).sentryBuild('server')));

/** The commit id, set on GitHub and where Lyra is deployed. With it, Sentry also sends the first two records below. */
const release = process.env.GITHUB_SHA || process.env.VERCEL_GIT_COMMIT_SHA;
const count = expect.any(Number);
const word = expect.stringMatching(/^[a-z_]+$/);
const time = expect.stringMatching(/^[\dT:.-]+Z$/);
const attrs = { release, environment: expect.any(String) };
/**
 * The records Sentry keeps of itself, and all that each may hold. None names a page or a person, and none has a trace.
 * They are the requests each minute, whether this server has met an error, and what was dropped before it was sent.
 */
const records: Record<string, { header: string[]; rows?: string; row?: object; rest: object }> = {
  sessions: { header: ['sdk', 'sent_at'], rows: 'aggregates', row: { started: time, exited: count, errored: count, crashed: count }, rest: { attrs } },
  session: {
    header: ['sdk', 'sent_at'],
    rest: {
      sid: expect.stringMatching(/^[\da-f]{32}$/), init: expect.any(Boolean), started: time, timestamp: time, duration: count, status: word, errors: count,
      attrs: { ...attrs, user_agent: expect.stringMatching(/^Node\.js\/\d+$/) },
    },
  },
  client_report: { header: [], rows: 'discarded_events', row: { reason: word, category: word, quantity: count }, rest: { timestamp: count } },
};
const kept = new Set<string>();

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
    for (const { type, header } of reports.filter((one) => !(one.type! in records))) {
      expect(['event', 'transaction']).toContain(type);
      expect(header.trace?.trace_id).toBeTruthy();
      expect(header.trace).not.toHaveProperty('transaction');
    }
    for (const { type, header, body } of reports.filter((one) => one.type! in records)) {
      const { header: names, rows = '', row, rest } = records[type!];
      const { [rows]: held = [], ...more } = JSON.parse(body) as Record<string, object[] | undefined>;
      expect(body).not.toContain('tickers');
      expect(Object.keys(header).sort()).toEqual(names);
      expect(more).toEqual(rest);
      for (const one of held) expect(one).toEqual(row);
      kept.add(type!);
    }
    // The service the page called was reached, and was told nothing about the page.
    expect(received.host).toBeTruthy();
    expect(received).not.toHaveProperty('baggage');
    expect(received).not.toHaveProperty('sentry-trace');
  });

  it('sends the first two only where the commit is known', () => {
    expect(['session', 'sessions'].filter((type) => kept.has(type))).toEqual(release ? ['session', 'sessions'] : []);
  });
});
