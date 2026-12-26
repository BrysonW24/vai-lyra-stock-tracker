import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { askedNames } from '@/lib/ai/asked-names';
import { buildGrounding } from '@/lib/ai/chat-context';
import { demoDashboardData } from '@/lib/demo-data';
import { moveDayWords } from '@/lib/home-words';
import { watchReasons } from '@/lib/watch-reasons';
import { UNIVERSE_TICKERS } from '@/lib/universe';
import type { SignalRow } from '@/types/scanner';
import type { StoredFundMove } from '@/lib/world-radar';

const NOW = new Date('2026-12-21T05:25:00Z');
const base = demoDashboardData.signals[0]!;
const parts = { rsiScore: 20, macdScore: 20, priceLocationScore: 0, trendScore: 12, volumeScore: 5 };
const nvda = { ...base, symbol: 'NVDA', companyName: 'NVIDIA Corporation', status: 'no_signal' as const, score: 57, scoreDelta: 2, scoreBreakdown: parts };
const dell = { ...nvda, symbol: 'DELL', companyName: 'Dell Technologies', score: 44 };
const bhp = { ...nvda, symbol: 'BHP.AX', companyName: 'BHP Group Limited', score: 41 };
/** Nine names above NVDA, so it is outside TOP SIGNALS, as it was on Production on 21 December. */
const higher = Array.from({ length: 9 }, (_, i) => ({ ...base, symbol: `TOP${i}`, companyName: `Higher ${i}`, score: 90 - i }));
const data = { ...demoDashboardData, portfolio: [], watchlist: [], signals: [...higher, nvda, dell, bhp] };
const filing = { symbol: 'NVDA', fund: 'A fund', firm: 'A firm', action: 'increase', form: '13F-HR', periodEnd: '2026-09-30', filingDate: '2026-11-14', comparedWith: '2026-06-30' } as StoredFundMove;

const given = (question: string, screen: string | null = null) =>
  buildGrounding(data, NOW, undefined, { screen, fundMoves: [filing], asked: askedNames(data.signals, question, screen) });

/** Every name the scan is set up with, from its own set-up file: far more than the built-in list. */
const SCAN = [...readFileSync('sql/_apply_all_scanner_schema.sql', 'utf8').matchAll(/^ *\('([A-Z0-9.]{1,8})', *'[A-Z0-9.]{1,8}', *'([^']+)'/gm)].map((m) => ({ symbol: m[1]!, companyName: m[2]! }));
const inScan = (question: string, screen: string | null = null) => askedNames(SCAN, question, screen);

describe('the score of a name outside the top eight', () => {
  it('reaches Ask when the reader names it, with the points behind it', () => {
    const text = given('Why does NVDA score 57, and what would lift it?', '/tickers/NVDA');
    expect(text).toContain('NAMES ASKED ABOUT');
    expect(text).toMatch(/- NVDA: score 57 .*Points: RSI 20 of 25, MACD 20 of 30, Price location 0 of 15, Trend 12 of 15, Volume 5 of 15/);
  });

  it('reaches Ask for a name the scan covers and the built-in list does not', () => {
    expect(UNIVERSE_TICKERS.some((t) => t.symbol === 'DELL')).toBe(false);
    expect(given('Why does DELL score 44?')).toMatch(/- DELL: score 44/);
  });

  it("gives its move with its day, and the reasons Home shows for a name it lists as one to watch", () => {
    const listed: SignalRow = { ...nvda, sample: undefined, status: 'strong_setup' as const, scoredOn: 'daily' as const, volumeRatio: 2.4, priceChange1d: 1.8, priceDay: '2026-12-18', priceFinal: true };
    const about = (signal: SignalRow) => buildGrounding({ ...data, signals: [...higher, signal] }, NOW, undefined, { asked: ['NVDA'] }).split('\n').find((line) => line.startsWith('- NVDA: score'))!;
    const reasons = watchReasons(listed).map(({ long }) => long);
    expect(reasons.length).toBeGreaterThan(0);
    expect(about(listed)).toContain(`Price +1.8% ${moveDayWords([listed])}. One to watch because: ${reasons.join('; ')}.`);
    expect(about({ ...listed, status: 'no_signal' })).not.toContain('One to watch because');
    expect(about({ ...listed, priceChange1d: Number.NaN })).toContain("Day's move not read");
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

  it('gives a name with no score its row and no points', () => {
    const none = { ...data, signals: [{ ...nvda, score: null, scoreDelta: null }] };
    const text = buildGrounding(none, NOW, undefined, { asked: ['NVDA'] });
    expect(text).toMatch(/NAMES ASKED ABOUT[^\n]*\n- NVDA: no score yet/);
    expect(text).not.toContain('Points:');
  });
});

describe('a name the reader holds', () => {
  const holding = { ...demoDashboardData.portfolio[0]!, symbol: 'NVDA', marketValue: 3100, unrealisedPnl: 300, unrealisedPnlPercent: 10.7, portfolioWeight: 40, priceBarDay: '2026-12-18' };
  const line = (over: object = {}, options: object = {}) =>
    buildGrounding({ ...data, mode: 'supabase', portfolio: [{ ...holding, ...over }] } as typeof data, NOW, undefined, { asked: ['NVDA'], ...options }).split('\n').find((one) => /^- NVDA: .*Points:/.test(one));

  it('starts with what it is worth, its gain and its weight, then its score', () => {
    expect(line()).toMatch(/^- NVDA: the reader holds it, \$3,100\.00 \(\+10\.7%\), weight 40%, price of 2026-12-18, score 57/);
  });

  it('keeps the rules HOLDINGS has: no gain with no saved cost, and no value or weight when the card gives them', () => {
    expect(line({}, { cardOwnsBook: true })).toMatch(/^- NVDA: the reader holds it, P\/L \+10\.7%, price of 2026-12-18, score 57/);
    expect(line({ averagePrice: 0, unrealisedPnlPercent: Number.NaN })).toContain('(No cost saved)');
    expect(line({ priceBarDay: null, priceSessionDate: undefined, priceAsOf: null })).toContain('the day of its price is not known, score 57');
  });

  it('is never said of the sample book', () => {
    expect(buildGrounding({ ...data, mode: 'demo', portfolio: [holding] } as typeof data, NOW, undefined, { asked: ['NVDA'] })).not.toContain('the reader holds it');
    expect(line({}, { soloMode: true })).not.toContain('the reader holds it');
    expect(given('NVDA?')).not.toContain('the reader holds it');
  });
});

describe('finding the names a question is about', () => {
  it('finds every scanned name by its ticker in capitals, and only that name', () => {
    expect(SCAN.length).toBeGreaterThan(90);
    // C3.ai's ticker is AI, which in a question is the subject. It is found as "$AI", as "C3.ai" and from its page.
    for (const { symbol } of SCAN.filter((row) => row.symbol !== 'AI')) expect(inScan(`Why does ${symbol} score this?`), symbol).toEqual([symbol]);
    expect(inScan('Why does $AI score this?')).toEqual(['AI']);
    expect(inScan('Why does C3.ai score this?')).toEqual(['AI']);
    expect(inScan('Why this score?', '/tickers/AI')).toEqual(['AI']);
  });

  it('finds every scanned name by its company name', () => {
    for (const { symbol, companyName } of SCAN) expect(inScan(`Why does ${companyName} score this?`), companyName).toContain(symbol);
  });

  it.each([
    ['Compare INTC and CSCO', ['CSCO', 'INTC']],
    ['why does nvda score 57', ['NVDA']],
    ['is mu oversold?', ['MU']],
    ['amd/dell, which is stronger?', ['AMD', 'DELL']],
    ['WHY DOES DELL SCORE 57', ['DELL']],
    ['What about Micron, Cisco and Zoom?', ['CSCO', 'MU', 'ZM']],
    ['What about Nvidia\u2019s score, or palantir\u2019s?', ['NVDA', 'PLTR']],
    ['Is Palo Alto weaker than Super Micro?', ['PANW', 'SMCI']],
    ['What does Block score?', ['XYZ']],
    ['What does Google score?', ['GOOG', 'GOOGL']],
    ['is facebook oversold?', ['META']],
    ['How is TSMC\u2019s setup?', ['TSM']],
    ['why does meta score this', ['META']],
    ['compare meta and tsmc', ['META', 'TSM']],
    ['WHAT DOES META SCORE NOW', ['META']],
    ['Is google\u2019s score above Facebook\u2019s?', ['GOOG', 'GOOGL', 'META']],
  ])('finds the names in "%s"', (question, names) => {
    expect(inScan(question).sort()).toEqual(names);
  });

  it.each([
    'How does this app work?', 'Which AI names are strong?', 'which ai names look oversold?', 'Should I block time for this?', 'What is an oracle?',
    'Which names are strong setups?', 'What is on the path now?', 'Is the S&P 500 up?', 'What is a P/E ratio?', "What's the net score?", 'WHAT IS THIS APP ON MY PHONE',
    "WHAT'S GOING ON NOW, TEAM", 'What does RSI mean?', 'How do we do it in the US?', 'What is a micro cap?', 'Is digital advertising up?', 'What did he say at the open?',
    'I googled it and found nothing', 'What is in the metadata?', 'Is the Taiwan market open?',
  ])('finds none in "%s"', (question) => {
    expect(inScan(question)).toEqual([]);
  });

  it('never makes up a name the scan does not cover', () => {
    expect(askedNames(data.signals, 'What do Google, Facebook, TSMC and meta score?', null)).toEqual([]);
  });

  it('puts the open page first, so names in the question never push it out', () => {
    expect(inScan('Compare INTC, CSCO, IBM, ADBE, ORCL and NFLX', '/tickers/NVDA')).toHaveLength(6);
    expect(inScan('Compare INTC, CSCO, IBM, ADBE, ORCL and NFLX', '/tickers/NVDA')[0]).toBe('NVDA');
    expect(askedNames(data.signals, 'Is BHP a strong setup?', '/tickers/NVDA')).toEqual(['NVDA', 'BHP.AX']);
    expect(inScan('Why this score?', '/tickers/ZZZZ')).toEqual([]);
    // The stock goes with the question from every page about it, not only its first.
    for (const page of ['/tickers/NVDA/more', '/tickers/nvda/events', '/emerging-winners/NVDA', '/small-caps/NVDA', '/ipos/NVDA']) expect(inScan('Why this score?', page), page).toEqual(['NVDA']);
    expect(askedNames(data.signals, 'What could go wrong?', '/tickers/BHP.AX/more')).toEqual(['BHP.AX']);
    for (const page of ['/tickers', '/ipos', '/small-caps', '/tickers/NVDA/other', '/watchlist/NVDA']) expect(inScan('Why this score?', page), page).toEqual([]);
  });
});
