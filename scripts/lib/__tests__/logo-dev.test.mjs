import { describe, expect, it } from 'vitest';
import { DEFAULT_LIMIT, downloadUrl, fromAnEarlierSource, lookupUrl, planRun, readLookup, validSecretKey } from '../logo-dev.mjs';

const ready = { data: { object: 'image', kind: 'logo', status: 'ready', url: 'https://img.logo.dev/assets/SEALED', etag: '9f2c1e7a4b8d3f60' }, metadata: {} };

describe('the Logo.dev key', () => {
  it('is the secret key, never the publishable one', () => {
    expect(validSecretKey('sk_live_abc123')).toBe(true);
    for (const bad of ['pk_live_abc123', '', undefined, 'sk_', 'sk_ has spaces']) expect(validSecretKey(bad)).toBe(false);
  });
});

describe('the lookup', () => {
  it('asks the one route by ticker, with an ASX name as it is written', () => {
    expect(lookupUrl('NVDA').href).toBe('https://api.logo.dev/v2/brands/logo?ticker=NVDA');
    expect(lookupUrl('BHP.AX').href).toBe('https://api.logo.dev/v2/brands/logo?ticker=BHP.AX');
  });

  it('reads a found logo as its signed address and its etag', () => {
    expect(readLookup(200, ready)).toEqual({ kind: 'ready', url: 'https://img.logo.dev/assets/SEALED', etag: '9f2c1e7a4b8d3f60' });
  });

  it('reads no logo, and a name still being read, as nothing to save', () => {
    expect(readLookup(404, { data: { object: 'image', status: 'not_found' } }).kind).toBe('none');
    expect(readLookup(202, { data: { object: 'image', status: 'not_indexed' } }).kind).toBe('later');
    expect(readLookup(200, { data: { status: 'ready', url: 'https://img.logo.dev/assets/SEALED' } }).kind).toBe('none');
    expect(readLookup(200, null).kind).toBe('none');
  });

  it('stops the run when the key is refused or the credit is used up', () => {
    for (const status of [401, 402, 403]) expect(readLookup(status, null).kind).toBe('stop');
  });

  it('waits as long as Logo.dev asks when there are too many requests, and never over two minutes', () => {
    expect(readLookup(429, null, new Headers({ 'RateLimit-Reset': '12' }))).toEqual({ kind: 'wait', seconds: 12 });
    expect(readLookup(429, null, new Headers({ 'Retry-After': '30' }))).toEqual({ kind: 'wait', seconds: 30 });
    expect(readLookup(429, null, new Headers({ 'RateLimit-Reset': '9999' }))).toEqual({ kind: 'wait', seconds: 120 });
    expect(readLookup(429, null)).toEqual({ kind: 'wait', seconds: 60 });
  });

  it('skips one name on any other answer and carries on', () => {
    expect(readLookup(500, null).kind).toBe('skip');
  });
});

describe('the download address', () => {
  it('is a signed asset on Logo.dev over https, asked for as a webp at the stored size', () => {
    expect(downloadUrl('https://img.logo.dev/assets/SEALED')?.href).toBe('https://img.logo.dev/assets/SEALED?format=webp&size=192');
  });

  it('is refused anywhere else', () => {
    for (const bad of ['http://img.logo.dev/assets/x', 'https://evil.example/assets/x', 'https://img.logo.dev.evil.example/assets/x', 'https://img.logo.dev/nvidia.com', 'https://user:pw@img.logo.dev/assets/x', 'not a url']) {
      expect(downloadUrl(bad)).toBeNull();
    }
  });
});

describe('what a run looks up', () => {
  const sources = { NVDA: { source: 'logo.dev', etag: 'a' } };

  it('leaves a name already held from Logo.dev alone, so a second run costs nothing for it', () => {
    expect(planRun({ wanted: ['NVDA', 'AMD', 'AMD'], sources })).toEqual({ lookups: ['AMD'], next: [], held: ['NVDA'] });
  });

  it('asks again for every name only when told to refresh', () => {
    expect(planRun({ wanted: ['NVDA', 'AMD'], sources, refresh: true }).lookups).toEqual(['NVDA', 'AMD']);
  });

  it('keeps one run inside the free month and leaves the rest for the next', () => {
    const wanted = Array.from({ length: DEFAULT_LIMIT + 3 }, (_, i) => `T${i}`);
    const plan = planRun({ wanted });
    expect(plan.lookups).toHaveLength(DEFAULT_LIMIT);
    expect(plan.next).toEqual(['T200', 'T201', 'T202']);
    expect(DEFAULT_LIMIT * 2).toBeLessThanOrEqual(500);
  });

  it('names the stored files that did not come from Logo.dev', () => {
    expect(fromAnEarlierSource({ NVDA: '/logos/NVDA.webp', AMD: '/logos/AMD.png', AAPL: '/logos/AAPL.png' }, sources)).toEqual(['AAPL', 'AMD']);
  });
});
