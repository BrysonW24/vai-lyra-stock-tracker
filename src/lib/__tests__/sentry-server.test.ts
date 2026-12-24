// @vitest-environment node
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { openPageThatBreaks, sentryBuild } from '../../../tests/setup/sentry-on-the-server';

const build = vi.hoisted(() => ({ current: null as ReturnType<typeof sentryBuild> | null }));
vi.mock('@sentry/nextjs', async () => (build.current = (await import('../../../tests/setup/sentry-on-the-server')).sentryBuild('server')));

describe('a page that breaks on the server', () => {
  beforeAll(async () => {
    vi.stubEnv('SENTRY_DSN', 'https://key@sentry.example/1');
    vi.stubEnv('NEXT_RUNTIME', 'nodejs');
    await import('../../../sentry.server.config');
  });

  it('is reported with what broke and the kind of page, and nothing else', async () => {
    const { reports, received } = await openPageThatBreaks(build.current!, '/tickers/QZXW?date=QZXW', '/tickers/[symbol]', 'it broke here');
    const error = reports.find((one) => one.type === 'event');
    const page = reports.find((one) => one.type === 'transaction');
    expect(error?.body).toContain('it broke here');
    expect(page?.body).toContain('/tickers/[symbol]');
    for (const { header, body } of [error!, page!]) {
      expect(header.trace?.trace_id).toBeTruthy();
      expect(header.trace).not.toHaveProperty('transaction');
      expect(JSON.stringify(header) + body).not.toContain('QZXW');
    }
    // The service the page called was reached, and was told nothing about the page.
    expect(received.host).toBeTruthy();
    expect(received).not.toHaveProperty('baggage');
    expect(received).not.toHaveProperty('sentry-trace');
  });
});
