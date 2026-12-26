import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DashboardData, SignalRow } from '@/types/scanner';

const got = vi.hoisted(() => ({ evidence: vi.fn() }));
vi.mock('@/lib/trading/practice-evidence', () => ({ readPracticeEvidence: got.evidence }));

import { buyReply, newIdeaReply, nothingNewReply, notScannedReply } from '@/lib/ai/idea-answer';
import { pickIdeas, type Idea } from '@/lib/circle/goal-note';
import { demoDashboardData } from '@/lib/demo-data';
import { cardIdea, type ChosenIdeas } from '@/lib/loop/read-idea';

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

/** With no database Home has no goal card, so its own ones to watch lead. */
const SOLO = { mode: 'solo' as const };

describe('a new idea with no database', () => {
  const four = [row({}), ...['AAA', 'BBB', 'CCC'].map((symbol, at) => row({ symbol, score: 79 - at }))];

  it('has one name leading and the next two named', async () => {
    const reply = await newIdeaReply(data(four, SOLO), [], null);
    expect(reply?.idea.symbol).toBe('NVDA');
    expect(reply?.idea.others).toEqual({ symbols: ['AAA', 'BBB'], name: '3 more to watch', names: 'AAA, BBB and 1 more' });
    expect(reply?.said).toContain('Also on the list: AAA, BBB and 1 more.');
    expect(reply?.tryStep?.label).toBe('Test NVDA with pretend money');
    expect(reply?.suggestions).toEqual(['What could go wrong with NVDA?']);
    expect(got.evidence).toHaveBeenCalledTimes(1);
  });

  it('leaves out what the reader holds or watches, and says nothing of it when it was not told', async () => {
    const known = await newIdeaReply(data(four, SOLO), ['NVDA'], null);
    expect(known?.idea.symbol).toBe('AAA');
    expect(known?.text).toContain('You do not hold or watch it.');
    expect((await newIdeaReply(data(four, SOLO), null, null))?.text).toBe("NVDA leads today's ones to watch.");
  });

  it('is nothing on the sample, or on a day with no strong setup', async () => {
    expect(await newIdeaReply(data(four, { mode: 'demo' }), [], null)).toBeNull();
    expect(await newIdeaReply(data([row({ status: 'watchlist_setup' })], SOLO), [], null)).toBeNull();
  });
});

describe('a day with nothing new, with no database', () => {
  const quiet = (over: Partial<SignalRow> = {}) => row({ status: 'watchlist_setup', ...over });

  it('says how many names were checked, on which day, and opens the radar', () => {
    expect(nothingNewReply(data([quiet(), quiet({ symbol: 'AAA' })]), null, null)).toEqual({
      text: 'Nothing new worth a look today.\nLyra checked 2 names, on prices from Wed 23 Dec.', suggestions: [], link: { label: 'Open radar', href: '/radar' },
    });
  });

  it('gives both days when the names were not all scanned on one', () => {
    expect(nothingNewReply(data([quiet(), quiet({ symbol: 'AAA', scoredDay: '2026-12-22' })]), [], null)?.text).toContain('on prices from Tue 22 Dec to Wed 23 Dec.');
  });

  it('says what the reader has is left out, when that is why there is none', () => {
    expect(nothingNewReply(data([row({})]), ['NVDA'], null)?.text).toContain('What you already hold or watch is left out.');
  });

  it('counts only names read on daily prices, and says how many were not', () => {
    const hourly = quiet({ symbol: 'AAA', scoredOn: undefined });
    expect(nothingNewReply(data([hourly]), null, null)).toBeNull();
    expect(nothingNewReply(data([quiet(), hourly]), null, null)?.text).toBe('Nothing new worth a look today.\nLyra checked 1 name, on prices from Wed 23 Dec.\n1 more could not be checked.');
  });

  it('is not said where it would be a guess', () => {
    expect(nothingNewReply(data([row({})]), null, null)).toBeNull();
    // A strong setup on the hourly scan's row: its reasons were not read.
    expect(nothingNewReply(data([row({ scoredOn: undefined })]), null, null)).toBeNull();
    expect(nothingNewReply(data([quiet({ sample: true })]), null, null)).toBeNull();
    expect(nothingNewReply(data([]), null, null)).toBeNull();
    expect(nothingNewReply(data([quiet()], { unavailable: true }), null, null)).toBeNull();
    expect(nothingNewReply(data([quiet()], { mode: 'demo' }), null, null)).toBeNull();
  });
});

describe('the idea the shared rule chose, the one Home shows', () => {
  const THURSDAY = new Date('2026-12-24T02:00:00Z');
  const run: Idea['risks'][number] = { kind: 'run', pct: 11, days: 30, source: 'Yahoo Finance', on: '2026-12-23' };
  const company = (symbol: string, name: string): Idea => ({
    symbol, company: name, industry: null, price: { value: 182.4, change: 1.8, source: 'Yahoo Finance', on: '2026-12-23' },
    reasons: [{ kind: 'insiders', people: 3, usd: 2_600_000, since: '2026-12-01', source: 'SEC Form 4', on: '2026-12-20' }], risks: [run],
  });
  const ready = (ideas: Idea[]): ChosenIdeas => ({ state: 'ready', picks: pickIdeas('2026-12-24', { own: [], ideas, past: [], shown: [] }, (symbol) => `/practice/${symbol}`), lookedAt: 98, unchecked: 2, pricesOn: '2026-12-23' });
  const two = ready([company('NVDA', 'NVIDIA'), company('AAA', 'Alder Works')]);
  // Of the two, the scan alone would lead with AAA.
  const scan = data([row({ status: 'watchlist_setup' }), row({ symbol: 'AAA' })]);

  it('leads with it whatever the scan ranks first, each figure with its own source and day', async () => {
    const reply = await newIdeaReply(scan, [], two, THURSDAY);
    expect(reply?.text).toBe('NVDA is new and worth a look today.\nYou do not hold or watch it.');
    expect(reply?.idea).toMatchObject({ symbol: 'NVDA', price: 'US$182.40', move: { tone: 'up' }, others: { symbols: ['AAA'] } });
    expect(group(reply, 'Against')).toEqual([{ fact: 'Up 11% in 30 days', source: 'Yahoo Finance, Wed 23 Dec close' }]);
    expect(group(reply, 'For')).toEqual([{ fact: '3 insiders bought US$2.6M', source: 'SEC Form 4, Sun 20 Dec' }]);
    expect(reply?.tryStep?.symbol).toBe('NVDA');
    // The scan's own evidence is of another rule, so it is not read.
    expect(got.evidence).not.toHaveBeenCalled();
  });

  it('is the company cardIdea gives Home', async () => {
    const home = cardIdea(two);
    expect(home.state === 'idea' && home.idea.symbol).toBe((await newIdeaReply(scan, [], two, THURSDAY))?.idea.symbol);
  });

  it('leaves out a name sent from the device, and offers no pretend trade that would be refused', async () => {
    expect((await newIdeaReply(scan, ['NVDA'], two, THURSDAY))?.idea.symbol).toBe('AAA');
    const late = await newIdeaReply(data([row({ priceDay: '2026-12-21' })]), null, two, THURSDAY);
    expect(late?.idea.symbol).toBe('NVDA');
    expect(late?.tryStep).toBeUndefined();
    expect(late?.goStep.label).toBe('Open NVDA');
  });

  it('says a quiet day, a weekend and a failed read apart, even when the scan has a strong setup', async () => {
    const none = ready([]);
    expect(await newIdeaReply(scan, null, none)).toBeNull();
    expect(nothingNewReply(scan, null, none)?.text).toBe('Nothing new worth a look today.\nLyra checked 98 companies, on prices from Wed 23 Dec.\n2 more could not be checked.');
    expect(await newIdeaReply(scan, null, { state: 'weekend' })).toBeNull();
    expect(nothingNewReply(scan, null, { state: 'weekend' })?.text).toBe('No new idea at the weekend.\nLyra looks again on Monday.');
    expect(await newIdeaReply(scan, null, { state: 'failed' })).toBeNull();
    expect(nothingNewReply(scan, null, { state: 'failed' })?.text).toBe("Today's idea could not be read just now.");
  });
});
