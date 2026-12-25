import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { resetRateLimits } from '@/lib/ratelimit';
import { POST } from '../route';
import { cspReportLine } from '../line';

const post = (body: string, from = '203.0.113.7') =>
  POST(new NextRequest('http://localhost/api/csp-report', { method: 'POST', body, headers: { 'x-real-ip': from } }));

describe('where the page policy sends its reports', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    resetRateLimits();
  });

  it('answers 204 with no body, whatever it is sent', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const body of ['', 'not json', '[]', '{"csp-report":{}}', JSON.stringify({ 'csp-report': { 'effective-directive': 'img-src', 'blocked-uri': 'https://example.com/a.png' } })]) {
      const answer = await post(body);
      expect(answer.status).toBe(204);
      expect(await answer.text()).toBe('');
    }
  });

  it('logs the rule and the host, and never the page the reader was on', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await post(JSON.stringify({ 'csp-report': { 'document-uri': 'https://lyra.example/stock/PRIVATE', referrer: 'https://lyra.example/portfolio', 'effective-directive': 'connect-src', 'blocked-uri': 'https://tracker.example.com/collect?who=me', 'script-sample': 'secret()' } }));
    expect(warn).toHaveBeenCalledTimes(1);
    const line = String(warn.mock.calls[0]![0]);
    expect(JSON.parse(line)).toEqual({ at: 'csp.report', rule: 'connect-src', host: 'tracker.example.com' });
    for (const kept of ['PRIVATE', 'portfolio', 'who=me', 'secret']) expect(line).not.toContain(kept);
  });

  it('logs nothing for a body that is not a report', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const body of ['', 'not json', '[]', '{"csp-report":{}}', '{"csp-report":{"effective-directive":"<b>"}}']) await post(body);
    expect(warn).not.toHaveBeenCalled();
  });

  it('reads 20 reports a minute from one address and drops the rest unread, still with 204', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-25T10:00:00Z'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const report = JSON.stringify({ 'csp-report': { 'effective-directive': 'img-src', 'blocked-uri': 'https://example.com/a.png' } });
    for (let sent = 0; sent < 30; sent += 1) expect((await post(report)).status).toBe(204);
    expect(warn).toHaveBeenCalledTimes(20);
    // Another address has its own budget.
    await post(report, '198.51.100.9');
    expect(warn).toHaveBeenCalledTimes(21);
    // A minute on, the first one's budget is back.
    vi.setSystemTime(new Date('2026-12-25T10:01:00Z'));
    await post(report);
    expect(warn).toHaveBeenCalledTimes(22);
  });

  it('drops a body longer than 8 KB without a line', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const long = JSON.stringify({ 'csp-report': { 'effective-directive': 'img-src', 'blocked-uri': 'https://example.com/a.png', pad: 'x'.repeat(9_000) } });
    expect((await post(long)).status).toBe(204);
    expect(warn).not.toHaveBeenCalled();
  });

  it('reads the newer list shape as well', () => {
    expect(cspReportLine(JSON.stringify([{ type: 'csp-violation', body: { effectiveDirective: 'script-src-elem', blockedURL: 'inline' } }]))).toEqual({ rule: 'script-src-elem', host: 'inline' });
  });

  it('keeps a bare word for what was blocked only when it is one plain word', () => {
    const line = (blocked: string) => cspReportLine(JSON.stringify({ 'csp-report': { 'violated-directive': "img-src 'self'", 'blocked-uri': blocked } }));
    expect(line('data')).toEqual({ rule: 'img-src', host: 'data' });
    expect(line('some words about a person')).toEqual({ rule: 'img-src', host: '' });
  });
});
