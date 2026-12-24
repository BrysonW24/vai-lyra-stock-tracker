import { describe, expect, it } from 'vitest';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { cutAddress, cutWords, scrubSentryEvent } from '@/lib/sentry-scrub';

describe('scrubSentryEvent', () => {
  it('removes the request body - it is where users put their own AI keys and conversations', () => {
    const event = scrubSentryEvent({
      request: {
        url: 'https://lyra.example/api/ai/chat',
        data: { ai: { apiKey: 'sk-user-secret' }, messages: [{ role: 'user', content: 'my salary is...' }] },
        cookies: { 'sb-access-token': 'jwt' },
        headers: { 'content-type': 'application/json' },
      },
    });
    expect(event.request).not.toHaveProperty('data');
    expect(event.request).not.toHaveProperty('cookies');
    expect(JSON.stringify(event)).not.toContain('sk-user-secret');
    expect(JSON.stringify(event)).not.toContain('salary');
  });

  it('removes credential headers whatever their casing, and keeps the harmless ones', () => {
    const event = scrubSentryEvent({
      request: {
        headers: {
          Authorization: 'Bearer abc', Cookie: 'a=b', 'X-Notification-Secret': 's3cret',
          'x-telegram-bot-api-secret-token': 't', 'X-Hub-Signature-256': 'sha256=..', 'user-agent': 'curl/8',
        },
      },
    });
    expect(Object.keys(event.request!.headers!)).toEqual(['user-agent']);
  });

  it('leaves an event with no request untouched', () => {
    const event: { message: string; request?: { data?: unknown } } = { message: 'boom' };
    expect(scrubSentryEvent(event)).toBe(event);
  });

  it('keeps the route of a request and drops the address, its query and where it came from', () => {
    const event = scrubSentryEvent({
      transaction: 'GET /tickers/QZXW',
      request: { url: 'https://lyra.example/tickers/QZXW?from=portfolio', method: 'GET', query_string: 'from=portfolio', headers: { Referer: 'https://lyra.example/tickers/QZXW', 'x-real-ip': '203.0.113.7', 'user-agent': 'curl/8' } },
      contexts: { nextjs: { request_path: '/tickers/QZXW?from=portfolio', router_path: '/tickers/[symbol]' }, trace: { data: { 'url.full': 'https://lyra.example/tickers/QZXW', 'http.response.status_code': 500 } } },
      exception: { values: [{ value: 'fetch failed: https://quotes.example/v8/QZXW?range=1d', stacktrace: { frames: [{ filename: 'https://lyra.example/tickers/QZXW' }, { filename: 'app:///_next/static/chunks/app/page.js' }] } }] },
      extra: { __serialized__: { holding: 'QZXW' } },
      spans: [{ op: 'http.client', description: 'GET https://db.example/rest/v1/holdings?symbol=eq.QZXW', data: { 'url.query': 'symbol=eq.QZXW', 'http.request.method': 'GET' } }],
    });
    expect(JSON.stringify(event)).not.toMatch(/QZXW|portfolio|203\.0/);
    expect(event).toMatchObject({
      transaction: 'GET /tickers/[symbol]',
      request: { url: 'https://lyra.example/tickers/[symbol]', method: 'GET', headers: { 'user-agent': 'curl/8' } },
      contexts: { nextjs: { request_path: '/tickers/[symbol]' }, trace: { data: { 'http.response.status_code': 500 } } },
      exception: { values: [{ value: 'fetch failed: https://quotes.example/other', stacktrace: { frames: [{ filename: 'https://lyra.example/tickers/[symbol]' }, { filename: 'app:///_next/static/chunks/app/page.js' }] } }] },
      spans: [{ description: 'GET https://db.example/rest/v1/holdings', data: { 'http.request.method': 'GET' } }],
    });
  });

  it('cuts an address wherever it sits in a message', () => {
    for (const [words, cut] of [
      ['[/holdings?date=QZXW]', '[/holdings'],
      ['at:/holdings?date=QZXW', 'at:/holdings'],
      ['x,https://a.b/tickers/QZXW', 'x,https://a.b/tickers/[symbol]'],
      ['<https://a.b/tickers/QZXW>', '<https://a.b/tickers/[symbol]>'],
      ['read a.b/tickers/QZXW, then localhost:3000/tickers/QZXW', 'read a.b/tickers/[symbol] then localhost:3000/tickers/[symbol]'],
      ['failed (/api/x?ids=QZXW,QZXY)', 'failed (/api/x'],
      ['{"url":"\\/tickers\\/QZXW"}', '{"url":"\\/tickers/[symbol]"}'],
      ['GET /tickers/[symbol]', 'GET /tickers/[symbol]'],
      ['and/or in src/lib/data.ts', 'and/or in src/lib/data.ts'],
    ]) expect(cutWords(words)).toBe(cut);
  });

  it('drops a part, a tag or a context nobody listed', () => {
    const event = scrubSentryEvent({
      event_id: 'e1', level: 'error', tags: { runtime: 'node', holding: 'QZXW' }, fingerprint: ['QZXW'], user: { ip_address: '203.0.113.7' }, a_later_part: 'QZXW',
      contexts: { browser: { name: 'Safari' }, state: { holding: 'QZXW' } }, exception: { values: [{ mechanism: { type: 'x', data: { from: 'QZXW' } }, stacktrace: { frames: [{ function: 'f', vars: { symbol: 'QZXW' } }] } }] },
    });
    expect(event).toEqual({
      event_id: 'e1', level: 'error', tags: { runtime: 'node' }, contexts: { browser: { name: 'Safari' } },
      exception: { values: [{ mechanism: { type: 'x' }, stacktrace: { frames: [{ function: 'f' }] } }] },
    });
  });

  it('knows every API route that takes a name', () => {
    const named = readdirSync(path.resolve('src/app/api'), { recursive: true }).map((file) => String(file).split(path.sep).join('/'))
      .filter((file) => file.endsWith('/route.ts') && file.includes('[')).map((file) => `/api/${file.slice(0, -'/route.ts'.length)}`);
    expect(named.length).toBeGreaterThan(0);
    expect(named.map((route) => cutAddress(`${route.replace(/\[[^\]]+\]/g, 'QZXW')}?a=1`))).toEqual(named);
    expect(['/api/ai/chat?x=1', '/api/QZXW', '/logos/QZXW.svg'].map(cutAddress)).toEqual(['/api/ai/chat', '/other', '/other']);
  });
});
