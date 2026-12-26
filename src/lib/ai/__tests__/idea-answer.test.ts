import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DashboardData, SignalRow } from '@/types/scanner';

const got = vi.hoisted(() => ({ evidence: vi.fn() }));
vi.mock('@/lib/trading/practice-evidence', () => ({ readPracticeEvidence: got.evidence }));

import { buyReply, newIdeaReply, nothingNewReply, notScannedReply } from '@/lib/ai/idea-answer';
import { demoDashboardData } from '@/lib/demo-data';

const row = (over: Partial<SignalRow>): SignalRow => ({
  ...demoDashboardData.signals[0]!, symbol: 'NVDA', companyName: 'NVIDIA', sample: false, status: 'strong_setup', score: 80, close: 182.4, priceChange1d: 1.8,
  scoredOn: 'daily', scoredDay: '2026-12-23', priceDay: '2026-12-23', priceFinal: true, volumeRatio: 2.1, distanceFromLow: 40, priceVsSma50: 4, ...over,
});
const data = (signals: SignalRow[], over: Partial<DashboardData> = {}) => ({ ...demoDashboardData, mode: 'supabase', unavailable: false, signals, portfolio: [], watchlist: [], ...over }) as DashboardData;
const group = (reply: Awaited<ReturnType<typeof buyReply>>, label: string) => reply?.idea.groups.find((one) => one.label === label)?.lines ?? [];

beforeEach(() => {
  got.evidence.mockReset().mockResolvedValue({
    reasons: [],
    count: { fact: '61 of 119 strong setups rose above costs in 20 trading days', from: 'Track Record, every past strong setup to Tue 24 Nov' },
    risk: { fact: 'Its biggest fall in the past year was 23%.', from: 'US$96.40 on 14 July to US$74.20 on 9 Oct (Yahoo).' },
  });
});

describe('"Should I buy it?" and "Buy it for me"', () => {
  it('show both sides with a source on every line, and a pretend trade first', async () => {
    const reply = await buyReply('question', 'NVDA', data([row({})]));
    expect(reply?.text).toMatch(/^Lyra does not say what to buy or sell\. Here is what is on record\.$/);
    expect(reply?.idea).toMatchObject({ symbol: 'NVDA', price: 'US$182.40', move: { tone: 'up' } });
    expect(reply?.idea.note).toContain('Price from Yahoo Finance, Wed 23 Dec.');
    expect(reply?.idea.groups.map((one) => one.label)).toEqual(['Against', 'For', 'How often strong setups rose']);
    expect(group(reply, 'For')).toEqual([
      { fact: "A strong setup on Lyra's scan", source: "Lyra's scan, Wed 23 Dec" },
      { fact: 'Volume 2.1 times its 20-day average', source: "Lyra's scan, Wed 23 Dec" },
      { fact: '4% above its 50-day average', source: "Lyra's scan, Wed 23 Dec" },
    ]);
    expect(group(reply, 'Against')).toEqual([{ fact: 'Its biggest fall in the past year was 23%', source: 'US$96.40 on 14 July to US$74.20 on 9 Oct (Yahoo)' }]);
    expect(reply?.idea.groups.flatMap((one) => one.lines).every((line) => line.source.length > 0)).toBe(true);
    expect(reply?.tryStep).toEqual({ symbol: 'NVDA', label: 'Try it with pretend money' });
    expect(reply?.said).toContain('- Its biggest fall in the past year was 23%');
  });

  it('say first that no order was placed when asked for one', async () => {
    expect((await buyReply('order', 'NVDA', data([row({})])))?.text).toMatch(/^No order was placed: Lyra cannot place orders\./);
  });

  it('never count volume or a nearby low in favour of a name that is not a strong setup', async () => {
    const reply = await buyReply('question', 'NVDA', data([row({ status: 'watchlist_setup', distanceFromLow: 2, priceVsSma50: -3.4 })]));
    expect(group(reply, 'For')).toEqual([]);
    expect(group(reply, 'Against').map((line) => line.fact)).toEqual(["Not a strong setup on Lyra's scan", '3% below its 50-day average', 'Its biggest fall in the past year was 23%']);
  });

  it('say what was not read', async () => {
    got.evidence.mockResolvedValue(null);
    const reply = await buyReply('question', 'NVDA', data([row({ scoredOn: undefined })]));
    expect(group(reply, 'Against')).toEqual([{ fact: 'Lyra could not check what could go wrong', source: 'Not read just now, which does not mean there is no risk' }]);
    expect(reply?.idea.note).toContain('Not checked: its daily prices, news.');
  });

  it('leave out a scan figure that has no day', async () => {
    const reply = await buyReply('question', 'NVDA', data([row({ scoredDay: undefined, priceDay: undefined, lastUpdated: undefined })]));
    expect(group(reply, 'For').map((line) => line.fact)).toEqual(["A strong setup on Lyra's scan"]);
    expect(reply?.idea.note).toContain('Not checked: its daily prices, news.');
  });

  it('keep what the scan holds with no price, and offer no pretend trade', async () => {
    const reply = await buyReply('question', 'NVDA', data([row({ close: 0 })]));
    expect(reply?.idea).toMatchObject({ price: 'No price', move: { text: 'Not read today', tone: 'flat' } });
    expect(group(reply, 'For').length).toBeGreaterThan(0);
    expect(reply?.idea.note).toEqual(['Not checked: its price today, news.']);
    expect(reply?.tryStep).toBeUndefined();
    expect(reply?.goStep.label).toBe('Open NVDA');
  });

  it('offer no pretend trade in a name with no score yet, and keep its evidence', async () => {
    const reply = await buyReply('question', 'NVDA', data([row({ score: Number.NaN })]));
    expect(group(reply, 'Against').length).toBeGreaterThan(0);
    expect(reply?.idea.price).toBe('US$182.40');
    expect(reply?.tryStep).toBeUndefined();
    expect(reply?.goStep.label).toBe('Open NVDA');
  });

  it('are nothing for a sample row, or a failed read', async () => {
    expect(await buyReply('question', 'NVDA', data([row({ sample: true })]))).toBeNull();
    expect(await buyReply('question', 'ZZZZ', data([row({})]))).toBeNull();
    expect(await buyReply('question', 'NVDA', data([row({})], { unavailable: true }))).toBeNull();
  });
});

it('say a name was not scanned, with no figure and no pretend trade', () => {
  expect(notScannedReply('question', 'SNAP')).toEqual({ text: 'Lyra does not say what to buy or sell. Lyra has not scanned SNAP, so there is no evidence for or against it here.', suggestions: [] });
  expect(notScannedReply('order', 'SNAP').text).toMatch(/^No order was placed/);
});

describe('a new idea', () => {
  const four = [row({}), ...['AAA', 'BBB', 'CCC'].map((symbol, at) => row({ symbol, score: 79 - at }))];

  it('has one name leading and the next two named', async () => {
    const reply = await newIdeaReply(data(four), []);
    expect(reply?.idea.symbol).toBe('NVDA');
    expect(reply?.idea.others).toEqual({ symbols: ['AAA', 'BBB'], name: '3 more to watch', names: 'AAA, BBB and 1 more' });
    expect(reply?.said).toContain('Also on the list: AAA, BBB and 1 more.');
    expect(reply?.tryStep?.label).toBe('Test NVDA with pretend money');
    expect(reply?.suggestions).toEqual(['What could go wrong with NVDA?']);
    expect(got.evidence).toHaveBeenCalledTimes(1);
  });

  it('leaves out what the reader holds or watches, and says nothing of it when it was not told', async () => {
    const known = await newIdeaReply(data(four), ['NVDA']);
    expect(known?.idea.symbol).toBe('AAA');
    expect(known?.text).toContain('You do not hold or watch it.');
    expect((await newIdeaReply(data(four), null))?.text).toBe("NVDA leads today's ones to watch.");
  });

  it('is nothing on the sample, or on a day with no strong setup', async () => {
    expect(await newIdeaReply(data(four, { mode: 'demo' }), [])).toBeNull();
    expect(await newIdeaReply(data([row({ status: 'watchlist_setup' })]), [])).toBeNull();
  });
});

describe('a day with nothing new', () => {
  const quiet = (over: Partial<SignalRow> = {}) => row({ status: 'watchlist_setup', ...over });

  it('says how many names were checked, on which day, and opens the radar', () => {
    expect(nothingNewReply(data([quiet(), quiet({ symbol: 'AAA' })]), null)).toEqual({
      text: 'Nothing new worth a look today.\nLyra checked 2 names, on prices from Wed 23 Dec.', suggestions: [], link: { label: 'Open radar', href: '/radar' },
    });
  });

  it('gives both days when the names were not all scanned on one', () => {
    expect(nothingNewReply(data([quiet(), quiet({ symbol: 'AAA', scoredDay: '2026-12-22' })]), [])?.text).toContain('on prices from Tue 22 Dec to Wed 23 Dec.');
  });

  it('says what the reader has is left out, when that is why there is none', () => {
    expect(nothingNewReply(data([row({})]), ['NVDA'])?.text).toContain('What you already hold or watch is left out.');
  });

  it('counts only names read on daily prices, and says how many were not', () => {
    const hourly = quiet({ symbol: 'AAA', scoredOn: undefined });
    expect(nothingNewReply(data([hourly]), null)).toBeNull();
    expect(nothingNewReply(data([quiet(), hourly]), null)?.text).toBe('Nothing new worth a look today.\nLyra checked 1 name, on prices from Wed 23 Dec.\n1 more could not be checked.');
  });

  it('is not said where it would be a guess', () => {
    expect(nothingNewReply(data([row({})]), null)).toBeNull();
    // A strong setup on the hourly scan's row: its reasons were not read.
    expect(nothingNewReply(data([row({ scoredOn: undefined })]), null)).toBeNull();
    expect(nothingNewReply(data([quiet({ sample: true })]), null)).toBeNull();
    expect(nothingNewReply(data([]), null)).toBeNull();
    expect(nothingNewReply(data([quiet()], { unavailable: true }), null)).toBeNull();
    expect(nothingNewReply(data([quiet()], { mode: 'demo' }), null)).toBeNull();
  });
});
