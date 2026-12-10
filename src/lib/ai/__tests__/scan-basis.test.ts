/** What the chat knows about the scan's age and basis, the screen, and the real-time check (board row 561). */
import { describe, expect, it } from 'vitest';
import { buildGrounding } from '../chat-context';
import { FACTOR_BANDS, scoringBandsLine } from '@/lib/score-bands';
import { ageWords, claimsRealTime, cleanScreen, removeRealTimeClaims, scanBasisFallback, scanBasisLine, scanBasisSentence, screenLine, splitSentences } from '../scan-basis';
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

describe('a real-time claim is replaced in place', () => {
  const truth = scanBasisSentence('2026-12-11T00:32:00Z', NOW);
  const TRUE_SENTENCES = [
    'MSFT trades at 410.50 on the last scan.',
    'MSFT scores 80.5 and is up +0.45%.',
    'NVDA RSI is 36.4, inside the reset band.',
    'The app is live on TestFlight.',
    'The RBA decision is live at 2:30pm.',
    'These prices are not real-time.',
    "I can't see live prices, only the scan.",
    'I cannot give real-time quotes.',
    "Lyra doesn't have live data; it works from the last scan.",
    'It works without real-time feeds.',
    'Prices are never up-to-the-minute.',
    'There is no live market feed here.',
    'Scores use daily bars, so they are not a real time read.',
    'A move of 2.15% on 17.3 VIX is typical.',
    'Version 0.184.17 went live yesterday.',
    'The score is not quite real-time.',
  ];
  const FALSE_SENTENCES = [
    'MSFT trades at 410.50 on live data.',
    'The figures are real-time market data.',
    'They reflect the actual market at the moment.',
    'Prices are not delayed, they are real-time.',
    'Prices are not stale; this is live data.',
    'Everything here updates in real time.',
    'You get up-to-the-minute quotes.',
    'We stream live prices to you.',
    'This is a live market feed.',
    'Lyra shows live quotes as it happens.',
  ];
  it.each(TRUE_SENTENCES)('keeps: %s', (sentence) => {
    expect(claimsRealTime(sentence)).toBe(false);
    expect(removeRealTimeClaims(`First point. ${sentence} Last point.`, truth)).toEqual({ text: `First point. ${sentence} Last point.`, removed: 0 });
  });
  it.each(FALSE_SENTENCES)('replaces: %s', (sentence) => {
    expect(claimsRealTime(sentence)).toBe(true);
    const out = removeRealTimeClaims(`Alpha is fine. Beta is fine. Gamma is fine. ${sentence} Delta is fine.`, truth);
    expect(out.removed).toBe(1);
    expect(out.text).toBe(`Alpha is fine. Beta is fine. Gamma is fine. ${truth} Delta is fine.`);
  });
  it('never cuts a price at its decimal point', () => {
    const out = removeRealTimeClaims('Alpha. Beta. Gamma. MSFT is 410.50 now. It is real-time. Delta. Epsilon.', truth);
    expect(out.text).toContain('MSFT is 410.50 now.');
    expect(out.text).not.toContain('410. ');
  });
  it('puts the truth where the claim was, and drops any further claim', () => {
    const out = removeRealTimeClaims('One. Two. Three. Four. It is real-time. Six. Live data here. Eight. Nine. Ten.', truth);
    expect(out.text).toBe(`One. Two. Three. Four. ${truth} Six. Eight. Nine. Ten.`);
    expect(out.removed).toBe(2);
  });
  it('falls back to the plain answer when more than half was touched', () => {
    const out = removeRealTimeClaims('It is real-time. It uses live data. Fine.', truth);
    expect(out.text.startsWith('I can only speak to the last scan.')).toBe(true);
    expect(removeRealTimeClaims('The figures are real-time market data.', truth).text).toBe(scanBasisFallback(truth));
  });
  it('splits on sentence ends only', () => {
    expect(splitSentences('MSFT is 410.50 (+0.45%). Next? Yes!')).toHaveLength(3);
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
    expect(cleanScreen('/tickers/BRK.B')).toBe('/tickers/BRK.B');
    expect(screenLine('/tickers/BRK.B')).toContain('BRK.B');
    expect(cleanScreen('/trades.x')).toBeNull();
    for (const bad of ['https://evil.example/x', '//evil', '/a b', '/<script>', 42, null, '/' + 'x'.repeat(80)]) expect(cleanScreen(bad)).toBeNull();
    expect(screenLine(null)).toBe('');
    expect(buildGrounding(demoDashboardData, NOW)).not.toContain('SCREEN:');
  });
});

describe('the chat knows the scoring bands (row 569)', () => {
  it('states the RSI band from the one source the scorecard reads, and decides inside/outside for the page name', () => {
    const msft = { ...demoDashboardData.signals[0]!, symbol: 'MSFT', rsi: 36.4 };
    const data = { ...demoDashboardData, signals: [msft, ...demoDashboardData.signals.slice(1)] };
    const text = buildGrounding(data, NOW, undefined, { screen: '/tickers/MSFT' });
    expect(text).toContain('RSI reset band 35-50');
    expect(text).toContain('THIS PAGE: MSFT RSI 36.4 - inside the RSI reset band 35-50.');
    const out = buildGrounding({ ...data, signals: [{ ...msft, rsi: 61.2 }] }, NOW, undefined, { screen: '/tickers/MSFT' });
    expect(out).toContain('THIS PAGE: MSFT RSI 61.2 - outside the RSI reset band 35-50.');
  });
  it('is the same words the scorecard prints', () => {
    expect(scoringBandsLine()).toContain(FACTOR_BANDS.rsi);
    expect(FACTOR_BANDS.rsi).toBe('reset band 35-50');
  });
});
