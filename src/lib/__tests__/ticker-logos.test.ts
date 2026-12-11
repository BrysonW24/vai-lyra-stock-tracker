import { describe, expect, it, vi } from 'vitest';
import { allTickerSymbols, faviconUrl, tickerDomain, tickerLogoSources, tickerLogoUrl } from '@/lib/ticker-logos';

describe('ticker-logos routing', () => {
  it('maps known tickers to domains, case-insensitively', () => {
    expect(tickerDomain('AMD')).toBe('amd.com');
    expect(tickerDomain('amd')).toBe('amd.com');
    expect(tickerDomain('META')).toBe('meta.com');
  });

  it('returns null for unknown tickers', () => {
    expect(tickerDomain('ZZZZ')).toBeNull();
  });

  it('snaps the favicon size to a served resolution', () => {
    expect(faviconUrl('amd.com', 12)).toContain('sz=32'); // <=16
    expect(faviconUrl('amd.com', 18)).toContain('sz=64'); // <=32
    expect(faviconUrl('amd.com', 64)).toContain('sz=128'); // larger
    expect(faviconUrl('amd.com')).toContain('domain=amd.com');
  });

  it('never builds a third-party favicon URL for a ticker', () => {
    for (const symbol of allTickerSymbols()) {
      for (const source of tickerLogoSources(symbol, 32)) expect(source.startsWith('/')).toBe(true);
    }
    expect(tickerLogoSources('AMD')).not.toContainEqual(expect.stringContaining('google.com'));
  });

  it('returns no sources (and a null url) for an unknown ticker with no override', () => {
    expect(tickerLogoSources('ZZZZ')).toEqual([]);
    expect(tickerLogoUrl('ZZZZ')).toBeNull();
  });

  it('exposes a sorted symbol list including the majors', () => {
    const all = allTickerSymbols();
    expect(all).toContain('AMD');
    expect(all).toContain('NVDA');
    expect([...all]).toEqual([...all].sort());
  });
});

describe('self-hosted logos', () => {
  it('uses the manifest entry and makes no third-party call for it', async () => {
    vi.resetModules();
    vi.doMock('@/lib/generated/ticker-logo-manifest.json', () => ({ default: { NVDA: '/logos/NVDA.png' } }));
    const mod = await import('@/lib/ticker-logos');
    expect(mod.tickerLogoSources('nvda')).toEqual(['/logos/NVDA.png']);
    expect(mod.tickerLogoSources('AMD')).toEqual([]); // letter badge, no third-party call
    vi.doUnmock('@/lib/generated/ticker-logo-manifest.json');
  });
});
