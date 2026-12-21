import { describe, expect, it } from 'vitest';
import { askedNames } from '@/lib/ai/asked-names';
import { buildGrounding } from '@/lib/ai/chat-context';
import { demoDashboardData } from '@/lib/demo-data';
import type { StoredFundMove } from '@/lib/world-radar';

const NOW = new Date('2026-12-21T05:25:00Z');
const base = demoDashboardData.signals[0]!;
const parts = { rsiScore: 20, macdScore: 20, priceLocationScore: 0, trendScore: 12, volumeScore: 5 };
const nvda = { ...base, symbol: 'NVDA', companyName: 'NVIDIA Corporation', status: 'no_signal' as const, score: 57, scoreDelta: 2, scoreBreakdown: parts };
const bhp = { ...nvda, symbol: 'BHP.AX', companyName: 'BHP Group Limited', score: 41 };
/** Nine names above NVDA, so it is outside TOP SIGNALS, as it was on Production on 21 December. */
const higher = Array.from({ length: 9 }, (_, i) => ({ ...base, symbol: `TOP${i}`, companyName: `Higher ${i}`, score: 90 - i }));
const data = { ...demoDashboardData, portfolio: [], watchlist: [], signals: [...higher, nvda, bhp] };
const filing: StoredFundMove = { symbol: 'NVDA', fund: 'A fund', firm: 'A firm', action: 'increase', form: '13F-HR', periodEnd: '2026-09-30', filingDate: '2026-11-14', comparedWith: '2026-06-30' } as StoredFundMove;

const given = (question: string, screen: string | null = null) =>
  buildGrounding(data, NOW, undefined, { screen, fundMoves: [filing], asked: askedNames(data.signals, question, screen) });

describe('the score of a name outside the top eight', () => {
  it('reaches Ask when the reader names it, with the points behind it', () => {
    const text = given('Why does NVDA score 57, and what would lift it?', '/tickers/NVDA');
    expect(text).toContain('NAMES ASKED ABOUT');
    expect(text).toMatch(/- NVDA: score 57 .*Points: RSI 20 of 25, MACD 20 of 30, Price location 0 of 15, Trend 12 of 15, Volume 5 of 15/);
  });

  it('was missing before: with no name asked about, the only figure out of 100 on its own line is not its score', () => {
    const text = buildGrounding(data, NOW, undefined, { fundMoves: [filing] });
    expect(text).not.toContain('NAMES ASKED ABOUT');
    expect(text).not.toMatch(/NVDA[^\n]*score 57/);
    expect(text).toMatch(/- NVDA \(NVIDIA[^\n]*conviction \d+\/100 \(this is not its score\)/);
  });

  it('counts no example award in that other figure', () => {
    expect(given('NVDA?')).not.toMatch(/- NVDA \(NVIDIA[^\n]*gov-award/);
  });

  it('is found by ticker in any case, by company name, and from the page Ask was opened on', () => {
    expect(askedNames(data.signals, 'why does nvda score 57', null)).toEqual(['NVDA']);
    expect(askedNames(data.signals, 'What about Nvidia’s score?', null)).toEqual(['NVDA']);
    expect(askedNames(data.signals, 'Why this score?', '/tickers/NVDA')).toEqual(['NVDA']);
    expect(askedNames(data.signals, 'Is BHP a strong setup?', '/tickers/NVDA')).toEqual(['BHP.AX', 'NVDA']);
  });

  it('adds nothing when no scanned name is meant', () => {
    expect(askedNames(data.signals, 'Which names are strong setups?', '/radar')).toEqual([]);
    expect(askedNames(data.signals, 'What is a micro cap?', '/tickers/ZZZZ')).toEqual([]);
    expect(given('Which names are strong setups?')).not.toContain('NAMES ASKED ABOUT');
  });

  it('gives a name with no score its row and no points', () => {
    const none = { ...data, signals: [{ ...nvda, score: null, scoreDelta: null }] };
    const text = buildGrounding(none, NOW, undefined, { asked: ['NVDA'] });
    expect(text).toMatch(/NAMES ASKED ABOUT[^\n]*\n- NVDA: no score yet/);
    expect(text).not.toContain('Points:');
  });
});
