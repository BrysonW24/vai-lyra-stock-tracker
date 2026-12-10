/** What the chat knows about the scan's age and basis, the screen, and the real-time check (board row 561). */
import { describe, expect, it } from 'vitest';
import { buildGrounding } from '../chat-context';
import { ageWords, claimsRealTime, cleanScreen, removeRealTimeClaims, scanBasisLine, scanBasisSentence, screenLine } from '../scan-basis';
import { demoDashboardData } from '@/lib/demo-data';
import { demoMarketContext } from '@/lib/market-context';

const NOW = new Date('2026-12-11T01:00:00Z');

describe('the scan age and basis are facts in the grounding', () => {
  it('says how long ago, and that it is daily bars and not real-time', () => {
    const data = { ...demoDashboardData, latestRun: { ...demoDashboardData.latestRun, finishedAt: '2026-12-11T00:32:00Z' } };
    const text = buildGrounding(data, NOW, { ...demoMarketContext, source: 'sample' });
    expect(text).toContain('LAST SCAN: 28 minutes ago.');
    expect(text).toMatch(/daily bars/);
    expect(text).toMatch(/not real-time and not live/);
  });
  it('never invents a time when it is not known', () => {
    expect(scanBasisLine('nonsense', NOW)).toContain('time not known');
    expect(scanBasisLine(null, NOW)).toContain('Never give a time for it');
    expect(ageWords('2026-12-10T22:00:00Z', NOW)).toBe('3 hours ago');
    expect(ageWords('2026-12-08T01:00:00Z', NOW)).toBe('3 days ago');
    expect(ageWords('2026-12-11T05:00:00Z', NOW)).toBeNull();
  });
});

describe('a real-time claim is removed from the answer', () => {
  const truth = scanBasisSentence('2026-12-11T00:32:00Z', NOW);
  it('replaces the sentence the demo gave (real-time data that reflects the market at the moment)', () => {
    const answer = 'The figures are real-time market data. They reflect the actual market at the moment. Scores use daily bars.';
    expect(claimsRealTime(answer)).toBe(true);
    const out = removeRealTimeClaims(answer, truth);
    expect(out.removed).toBe(2);
    expect(out.text).not.toMatch(/real-time market data/);
    expect(out.text).toContain('Scores use daily bars.');
    expect(out.text).toContain('as of the last scan, 28 minutes ago');
  });
  it('keeps a sentence that denies it, and leaves an ordinary answer alone', () => {
    const denies = 'These prices are not real-time. They come from the last scan.';
    expect(removeRealTimeClaims(denies, truth)).toEqual({ text: denies, removed: 0 });
    expect(removeRealTimeClaims('MSFT scores 80.', truth).removed).toBe(0);
  });
});

describe('the chat is given the screen it was opened from', () => {
  it('names the trade log and tells the model that "this screen" means it', () => {
    const text = buildGrounding(demoDashboardData, NOW, undefined, { screen: '/trades' });
    expect(text).toContain('opened Ask Lyra from the Trade log');
    expect(text).toMatch(/"This screen" and "this page" mean that page/);
    expect(text).toMatch(/Explain any term like regime, VIX or RSI/);
  });
  it('names a ticker page, and accepts only a plain app path', () => {
    expect(screenLine('/tickers/nvda')).toContain('the page for NVDA');
    expect(cleanScreen('/trades')).toBe('/trades');
    for (const bad of ['https://evil.example/x', '//evil', '/a b', '/<script>', 42, null, '/' + 'x'.repeat(80)]) expect(cleanScreen(bad)).toBeNull();
    expect(screenLine(null)).toBe('');
    expect(buildGrounding(demoDashboardData, NOW)).not.toContain('SCREEN:');
  });
});
