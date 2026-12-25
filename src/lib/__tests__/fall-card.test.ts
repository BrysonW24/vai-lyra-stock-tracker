/** The words, scale and points of the fall cards (chart-drawdown-v3.html), for made-up names. */
import { describe, expect, it } from 'vitest';
import type { Fall, HoldingsFall } from '@/lib/below-peak';
import { fallCard, fallPct, fallScale, fallTiles, nameFall, type LimitRead } from '@/lib/fall-card';

const DAY = 86_400_000;
const LAST = Date.parse('2026-12-23');
const days = (count: number) => Array.from({ length: count }, (_, at) => new Date(LAST - (count - 1 - at) * DAY).toISOString().slice(0, 10));
/** A fall that stands at its high except on the days given, counted back from the last. */
function fall(count: number, back: Record<number, number>, peakBack = 11): Fall {
  const list = days(count);
  const depths = list.map((_, at) => back[count - 1 - at] ?? 0);
  const now = depths[count - 1]!;
  return { days: list, depths, now, peakDay: list[count - 1 - (now === 0 ? 0 : peakBack)]!, toGetBackPct: now === 0 ? 0 : (100 / (100 + now) - 1) * 100 };
}
const held = (over: Partial<HoldingsFall>): HoldingsFall => ({ fall: null, sincePeak: null, cutShort: false, leftOut: [], lastDayOpen: false, ...over });
const TWENTY: LimitRead = { state: 'set', pct: 20 };
const NONE: LimitRead = { state: 'none' };

describe('the scale', () => {
  it('matches the drawing for the falls it draws', () => {
    expect(fallScale(-8, 20)).toEqual({ marks: [10, 20], bottom: 25 });
    expect(fallScale(-8, null)).toEqual({ marks: [10, 20], bottom: 25 });
    expect(fallScale(-22, 20)).toEqual({ marks: [10, 20, 30], bottom: 30 });
    // With no label to hang under it, a deeper fall keeps the finer lines.
    expect(fallScale(-26.2, 20, false)).toEqual({ marks: [10, 20, 30], bottom: 30 });
    // A small one is still left looking small.
    expect(fallScale(-5.8, null, false)).toEqual({ marks: [10, 20], bottom: 25 });
    expect(fallScale(-1.1, null)).toEqual({ marks: [1, 2, 3], bottom: 3 });
  });

  it('always holds the fall and the limit, and never goes under losing everything', () => {
    for (let deepest = 0; deepest <= 100; deepest += 2.5) {
      for (const limit of [null, 1, 15, 33, 60, 90]) {
        const { marks, bottom } = fallScale(-deepest, limit);
        expect(bottom).toBeGreaterThanOrEqual(Math.max(deepest, limit ?? 0));
        expect(bottom).toBeLessThanOrEqual(100);
        expect(marks.length).toBeGreaterThan(0);
        expect(marks.length).toBeLessThanOrEqual(3);
        expect(marks[marks.length - 1]).toBeLessThanOrEqual(bottom);
      }
    }
  });
});

describe('everything you hold', () => {
  it('inside the limit: the deepest fall of the period, the limit, and where it stands now', () => {
    const card = fallCard(held({ fall: fall(700, { 257: -8, 0: -0.4 }) }), '1Y', TWENTY, 'AUD')!;
    expect(card).toMatchObject({ label: 'Deepest fall in a year', value: '-8.0%', sub: 'Your limit is -20%', past: null, note: 'Now 0.4% below its peak of 12 Dec', periods: true, most: null, toGetBack: null });
    expect(card.picture.worst).toMatchObject({ day: '10 Apr 2026', pct: '-8.0%' });
    expect(card.picture.depths[card.picture.worst!.at]).toBe(-8);
    expect(card.picture.days).toEqual(['Dec 2025', 'Jun', 'Dec']);
  });

  it('names the period it can stand behind', () => {
    const long = held({ fall: fall(700, { 400: -30, 20: -5 }) });
    expect(fallCard(long, '6M', NONE, 'AUD')).toMatchObject({ label: 'Deepest fall in six months', value: '-5.0%' });
    expect(fallCard(long, 'Held', NONE, 'AUD')).toMatchObject({ label: 'Deepest fall since you bought', value: '-30.0%' });
    expect(fallCard({ ...long, cutShort: true }, 'Held', NONE, 'AUD')!.label).toBe('Deepest fall in five years');
    // Held for four months, there is no year to speak of.
    expect(fallCard(held({ fall: fall(120, { 20: -5 }) }), '1Y', NONE, 'AUD')!.label).toBe('Deepest fall since you bought');
  });

  it('past the limit: what it is now, the limit once with its day, who lost most and the rise back', () => {
    const past = fall(300, { 21: -21, ...Object.fromEntries(Array.from({ length: 21 }, (_, at) => [at, -20.6])) }, 200);
    const lost = (names: Array<[string, number]>) => held({ fall: past, sincePeak: { money: names.reduce((sum, [, money]) => sum + money, 0), names: names.map(([symbol, money]) => ({ symbol, money })) } });
    const card = fallCard(lost([['NWR.AX', -10_900], ['OAK.AX', -8_300]]), '1Y', TWENTY, 'AUD')!;
    expect(card).toMatchObject({ label: 'Below your peak now', value: '-20.6%', sub: null, note: null, past: 'Past your 20% limit since 2 Dec', toGetBack: '+25.9%' });
    expect(card.most).toEqual({ symbol: 'NWR.AX', name: 'NWR.AX did most of it', second: 'A$10,900 of A$19,200' });
    // Under half of it is not most of it.
    expect(fallCard(lost([['NWR.AX', -7_900], ['OAK.AX', -6_300], ['ELM.AX', -5_000]]), '1Y', TWENTY, 'AUD')!.most).toMatchObject({ name: 'NWR.AX fell the most', second: 'A$7,900 of A$19,200' });
    // More than all of it, because another name rose, is not a part of it.
    expect(fallCard(lost([['NWR.AX', -7_900], ['OAK.AX', 3_000]]), '1Y', TWENTY, 'AUD')!.most).toMatchObject({ name: 'NWR.AX fell the most', second: 'A$7,900 since your peak' });
    expect(fallCard(lost([['NWR.AX', -7_900]]), '1Y', TWENTY, 'AUD')!.most).toBeNull();
    // Two that lost the same: neither is the one.
    expect(fallCard(lost([['NWR.AX', -7_900], ['OAK.AX', -7_900]]), '1Y', TWENTY, 'AUD')!.most).toBeNull();
  });

  it('exactly at the limit is not past it, and one it came back from is not past now', () => {
    expect(fallCard(held({ fall: fall(300, { 0: -20 }) }), '1Y', TWENTY, 'AUD')!.past).toBeNull();
    expect(fallCard(held({ fall: fall(300, { 30: -24, 0: -3 }) }), '1Y', TWENTY, 'AUD')).toMatchObject({ past: null, value: '-24.0%', sub: 'Your limit is -20%' });
  });

  it('with no limit it gives the day in its place and draws no limit', () => {
    const card = fallCard(held({ fall: fall(700, { 257: -8 }) }), '1Y', NONE, 'AUD')!;
    expect(card.sub).toBe('10 Apr 2026');
    expect(card.picture).toMatchObject({ limitPct: null, worst: null });
  });

  it('says a limit that could not be read is not drawn, and never that there is none', () => {
    expect(fallCard(held({ fall: fall(700, { 257: -8 }) }), '1Y', { state: 'unread' }, 'AUD')!.facts).toContain('Your limit could not be read just now, so it is not drawn.');
  });

  it('before there is anywhere to keep a limit, still draws the fall and says so', () => {
    const card = fallCard(held({ fall: fall(700, { 257: -8 }) }), '1Y', { state: 'nowhere' }, 'AUD')!;
    expect(card).toMatchObject({ value: '-8.0%', picture: { limitPct: null } });
    expect(card.facts).toContain("Your own limit can't be saved yet, so none is drawn.");
  });

  it('with a few days of prices it counts them and offers no periods', () => {
    const card = fallCard(held({ fall: fall(6, { 3: -1.1, 0: -0.6 }, 2) }), '1Y', NONE, 'AUD')!;
    expect(card).toMatchObject({ label: 'Below your peak now', value: '-0.6%', sub: '6 days of prices so far', periods: false });
    expect(card.facts.slice(0, 2)).toEqual(['A fall can take months to show.', 'This starts the day you bought your first holding.']);
    expect(card.picture.days).toEqual(['18 Dec', '23 Dec']);
  });

  it('gives nothing when there is no line, and says today is not a close', () => {
    expect(fallCard(held({}), '1Y', NONE, 'AUD')).toBeNull();
    expect(fallCard(held({ fall: fall(700, { 257: -8 }), lastDayOpen: true }), '1Y', NONE, 'AUD')!.facts).toContain('The last point is today so far, not a close.');
  });

  it('never prints a minus nought', () => {
    expect(fallPct(-0.01)).toBe('0.0%');
    expect(fallCard(held({ fall: fall(700, { 257: -8, 0: -0.01 }) }), '1Y', TWENTY, 'AUD')!.note).toBe('Now under 0.1% below its peak of 12 Dec');
  });
});

const series = (closes: number[]) => ({ dates: days(closes.length), closes, lastDayFinished: true });

describe('a small picture a name', () => {
  it('puts every name on one scale, and starts a new listing part-way along', () => {
    const year = Array.from({ length: 366 }, (_, at) => (at === 200 ? 78 : at === 365 ? 95 : 100));
    const { tiles, bottom, second } = fallTiles(['NWR', 'OAK', 'ELM'], { NWR: series(year), OAK: series([50, 50, 49]), ELM: null }, 20);
    expect(second).toBe('1 year · all on one scale · dashed is your 20%');
    expect(tiles[0]).toMatchObject({ words: '5.0% below, 22% at worst' });
    expect(tiles[1]!.depths).toHaveLength(tiles[0]!.depths!.length);
    expect(tiles[1]!.depths![0]).toBeNull();
    expect(tiles[2]).toEqual({ symbol: 'ELM', depths: null, words: 'No past prices read' });
    expect(bottom).toBeGreaterThanOrEqual(22);
  });

  it('leaves the limit out of the words when there is none', () => {
    expect(fallTiles(['NWR'], { NWR: series([50, 51, 52]) }, null)).toMatchObject({ second: '1 year · all on one scale', tiles: [{ words: 'At its peak, no fall in a year' }] });
  });
});

describe('a few days of prices for an older purchase', () => {
  it('says what was not read, and not that the line starts at the purchase', () => {
    const facts = fallCard(held({ fall: fall(6, { 0: -1 }, 2), cutShort: true }), '1Y', NONE, 'AUD')!.facts;
    expect(facts).toContain('Prices before 18 Dec were not read.');
    expect(facts.join(' ')).not.toContain('the day you bought');
  });
});

describe('a share whose prices stopped', () => {
  const long = { dates: ['2025-01-20', '2025-01-21', '2025-01-22'], closes: [100, 90, 80], lastDayFinished: true };
  it('is not drawn up to today, and says when its prices stopped', () => {
    expect(fallTiles(['NWR', 'GONE'], { NWR: series([50, 51, 52]), GONE: long }, null).tiles[1]).toEqual({ symbol: 'GONE', depths: null, words: 'No prices since 22 Jan 2025' });
    expect(nameFall('GONE', long, 'USD', '1Y', 20, '2026-12-23')).toMatchObject({ label: 'Below its peak at its last close', facts: ['No prices since 22 Jan 2025.'] });
  });
});

describe('one name opened', () => {
  const closes = Array.from({ length: 366 }, (_, at) => (at < 20 ? 270 + at : at === 246 ? 220 : at > 246 ? 241 : 260));
  it('says where it is, when it went past, its peak and the rise back', () => {
    expect(nameFall('NWR.AX', series(closes), 'AUD', '1Y', 20, '2026-12-23')).toMatchObject({
      label: 'Below its peak now', value: '-16.6%', sub: 'It went past 20% in Aug',
      peak: { day: '11 Jan 2026', price: 'A$289.00' }, toGetBack: '+19.9%',
      picture: { limitPct: 20, worst: { day: '26 Aug 2026', pct: '-23.9%' } },
    });
  });
  it('without a limit gives the worst and its day, and is empty when nothing was read', () => {
    expect(nameFall('NWR.AX', series(closes), 'AUD', '1Y', null)!.sub).toBe('-23.9% at worst, 26 Aug 2026');
    expect(nameFall('NWR.AX', null, 'AUD', '1Y', 20)).toBeNull();
  });
});
