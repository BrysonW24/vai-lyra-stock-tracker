import { describe, expect, it } from 'vitest';
import type { HoldingActions } from '@/lib/market/corporate-actions';
import { dividendsComing, type DividendsComingInput } from '@/lib/portfolio-dividends';
import type { PortfolioHolding } from '@/types/scanner';

// 11am in Sydney on Thursday 24 December, still Wednesday 23 December in New York.
const now = new Date('2026-12-24T00:00:00Z');
const held = (symbol: string, quantity: number, patch: Partial<PortfolioHolding> = {}): PortfolioHolding =>
  ({ symbol, quantity, currency: symbol.endsWith('.AX') ? 'AUD' : 'USD', ...patch }) as PortfolioHolding;
const paid = (currency: string | null, dividends: Array<[string, number]>): HoldingActions =>
  ({ currency, dividends: dividends.map(([exDate, amount]) => ({ exDate, amount })), splits: [], closes: {}, readAt: '2026-12-23T00:00:00Z' }) as HoldingActions;
const coming = (patch: Partial<DividendsComingInput>) =>
  dividendsComing({ holdings: [], actions: {}, currencies: ['AUD'], into: (amount, from, to) => (from === to ? amount : from === 'USD' ? amount * 2 : amount / 2), slotOf: () => 0, now, ...patch });

describe('dividends coming', () => {
  it('puts last year’s dates 52 weeks on, on the shares held now, soonest first', () => {
    const card = coming({
      holdings: [held('BHP.AX', 100), held('CBA.AX', 50)],
      actions: { 'BHP.AX': paid('AUD', [['2026-03-05', 0.85], ['2026-09-03', 0.9]]), 'CBA.AX': paid('AUD', [['2026-02-19', 2], ['2026-08-20', 2.5]]) },
    });
    // 19 Feb 2026 is a Thursday, and so is 18 Feb 2027. 50 at A$2 and 100 at A$0.85.
    expect(card.keys.map(({ name, value }) => `${name} ${value}`)).toEqual(['CBA.AX 18 Feb, about A$100', 'BHP.AX 4 Mar, about A$85']);
    expect(card.words[0]).toBe("About A$185 in the next three months, from last year's dates and amounts.");
    expect(card.ticks.map((tick) => tick.text)).toEqual(['Jan', 'Feb', 'Mar']);
    // 57 days after 23 December, of 92.
    expect(card.dots.find((dot) => dot.name === 'CBA.AX')!.at).toBeCloseTo(57 / 92, 6);
    expect(card.notes).toEqual([]);
  });

  it('uses a date the source already has in place of the estimate, and never both', () => {
    const card = coming({ holdings: [held('CBA.AX', 50)], actions: { 'CBA.AX': paid('AUD', [['2026-02-19', 2], ['2026-08-20', 2.5], ['2027-02-10', 2.2]]) } });
    expect(card.keys.map((key) => key.value)).toEqual(['10 Feb, A$110']);
    expect(card.words[0]).toBe('A$110 in the next three months.');
  });

  it('does not expect again a yearly dividend that has just gone', () => {
    expect(coming({ holdings: [held('CBA.AX', 50)], actions: { 'CBA.AX': paid('AUD', [['2025-12-29', 2], ['2026-12-10', 2]]) } }).dots).toEqual([]);
  });

  it('gives a monthly payer one line, with each date and the sum', () => {
    const months = Array.from({ length: 12 }, (_, month): [string, number] => [`2026-${String(month + 1).padStart(2, '0')}-10`, 0.1]);
    const card = coming({ holdings: [held('MTH.AX', 100)], actions: { 'MTH.AX': paid('AUD', months) } });
    expect(card.dots).toHaveLength(3);
    expect(card.keys.map((key) => key.value)).toEqual(['9 Jan, 9 Feb and 9 Mar, about A$30 in all']);
  });

  it('adds in the total’s own currency, and keeps two apart when there is no rate', () => {
    const holdings = [held('CBA.AX', 50), held('MSFT', 10)];
    const actions = { 'CBA.AX': paid('AUD', [['2026-02-19', 2]]), MSFT: paid('USD', [['2026-02-19', 1]]) };
    expect(coming({ holdings, actions }).words[0]).toContain('About A$120 in');
    const apart = coming({ holdings, actions, currencies: ['AUD', 'USD'], into: (amount, from, to) => (from === to ? amount : null) });
    expect(apart.words[0]).toContain('About A$100 and US$10 in');
  });

  it('names what it leaves out: not read, a share count in doubt, no rate', () => {
    const card = coming({
      holdings: [held('CBA.AX', 50), held('BHP.AX', 10), held('TSLA', 1, { splitUnclear: true } as Partial<PortfolioHolding>), held('MSFT', 10)],
      actions: { 'CBA.AX': paid('AUD', [['2026-02-19', 2]]), 'BHP.AX': null, TSLA: paid('USD', [['2026-02-19', 1]]), MSFT: paid('USD', [['2026-02-19', 1]]) } as DividendsComingInput['actions'],
      into: (amount, from, to) => (from === to ? amount : null),
    });
    expect(card.keys.map((key) => key.name)).toEqual(['CBA.AX']);
    expect(card.notes).toEqual(['BHP.AX: dividends not read.', 'TSLA: amount not known.', 'MSFT: no exchange rate.']);
  });

  it('says none is due, or that nothing pays, only when every holding was read', () => {
    const later = { 'CBA.AX': paid('AUD', [['2026-08-20', 2]]) };
    expect(coming({ holdings: [held('CBA.AX', 50)], actions: later }).words).toEqual(['None due in the next three months, going by the last year.']);
    expect(coming({ holdings: [held('CBA.AX', 50), held('BHP.AX', 1)], actions: later }).words).toEqual(['None found in the next three months.']);
    expect(coming({ holdings: [held('AMD', 5)], actions: { AMD: paid('USD', []) } }).words).toEqual(['None of your holdings paid a dividend in the last year.']);
    const unread = coming({ holdings: [held('AMD', 5), held('BHP.AX', 1)], actions: { AMD: paid('USD', []), 'BHP.AX': null } });
    expect(unread.words).toEqual(['None found in the next three months.']);
    expect(unread.notes).toEqual(['BHP.AX: dividends not read.']);
  });

  const values = (dividends: Array<[string, number]>, quantity = 100) => {
    const card = coming({ holdings: [held('EXA', quantity)], actions: { EXA: paid('USD', dividends) }, currencies: ['USD'] });
    return { keys: card.keys.map((key) => key.value), words: card.words, notes: card.notes, dots: card.dots.length };
  };
  /** A quarterly payer from February 2024 to November 2026. */
  const quarterly = (amount = 0.25): Array<[string, number]> =>
    [2024, 2025, 2026].flatMap((year) => ['02-09', '05-11', '08-10', '11-09'].map((day): [string, number] => [`${year}-${day}`, amount]));

  it('expects a steady quarterly payer again', () => {
    expect(values(quarterly())).toMatchObject({ keys: ['8 Feb, about US$25'], notes: [] });
  });

  it('expects nothing of a dividend that stopped, says why, and keeps a date the source carries', () => {
    const stopped = quarterly().filter(([day]) => day <= '2026-02-09');
    expect(values(stopped)).toMatchObject({ keys: [], words: ['None found in the next three months.'], notes: ['EXA: no dividend when one was last due, so none is estimated.'] });
    expect(values([...stopped, ['2027-01-20', 0.1]]).keys).toEqual(['20 Jan, US$10']);
  });

  it('leaves out a one-off, even on the same day as a usual payment, and says so', () => {
    expect(values([...quarterly(), ['2026-02-20', 15]])).toMatchObject({ keys: ['8 Feb, about US$25'], notes: ['EXA: a one-off dividend last year is left out.'] });
    expect(values([...quarterly(), ['2026-02-09', 15]]).keys).toEqual(['8 Feb, about US$25']);
    // A date already set 10 days late takes the place of its estimate, special or no.
    expect(values([...quarterly(), ['2026-02-20', 15], ['2027-02-18', 0.3]]).keys).toEqual(['18 Feb, US$30']);
    // Paid two years running, it is part of the pattern.
    expect(values([...quarterly(), ['2025-02-20', 15], ['2026-02-20', 15]])).toMatchObject({ keys: ['8 Feb and 19 Feb, about US$1,525 in all'], notes: [] });
  });

  it('leaves out a one-off beside half-yearly and yearly dividends, on its own date or the usual one', () => {
    const yearly = (day: string, amount: number) => [2023, 2024, 2025, 2026].map((year): [string, number] => [`${year}-${day}`, amount]);
    const halfYearly = [...yearly('02-19', 0.5), ...yearly('08-20', 0.6)];
    const notes = ['EXA: a one-off dividend last year is left out.'];
    expect(values(halfYearly)).toMatchObject({ keys: ['18 Feb, about US$50'], notes: [] });
    expect(values([...halfYearly, ['2026-03-12', 5]])).toMatchObject({ keys: ['18 Feb, about US$50'], notes });
    expect(values([...halfYearly, ['2026-02-19', 5]])).toMatchObject({ keys: ['18 Feb, about US$50'], notes });
    expect(values([...yearly('02-19', 1), ['2026-03-12', 9]])).toMatchObject({ keys: ['18 Feb, about US$100'], notes });
  });

  it('does not call a yearly payer stopped for want of a second special', () => {
    const yearly = [2023, 2024, 2025, 2026].map((year): [string, number] => [`${year}-02-19`, 1]);
    expect(values([...yearly, ['2025-09-10', 9]])).toMatchObject({ keys: ['18 Feb, about US$100'], notes: [] });
  });

  it('does not call a new payer stopped, nor one whose date moved by a month', () => {
    expect(values([['2026-03-09', 0.25], ['2026-06-08', 0.25], ['2026-09-07', 0.25], ['2026-12-07', 0.25]])).toMatchObject({ keys: ['8 Mar, about US$25'], notes: [] });
    expect(values(quarterly().map(([day, amount]): [string, number] => (day === '2026-11-09' ? ['2026-12-09', amount] : [day, amount])))).toMatchObject({ keys: ['8 Feb, about US$25'], notes: [] });
  });

  it('never rounds a small dividend to nothing, in its line or in the total', () => {
    const small = values(quarterly(0.004));
    expect(small.keys).toEqual(['8 Feb, under US$1']);
    expect(small.words[0]).toBe("Under US$1 in the next three months, from last year's dates and amounts.");
    const both = coming({
      holdings: [held('EXA', 100), held('CBA.AX', 50)],
      actions: { EXA: paid('USD', quarterly(0.004)), 'CBA.AX': paid('AUD', [['2026-02-19', 2]]) },
      currencies: ['USD', 'AUD'],
      into: (amount, from, to) => (from === to ? amount : null),
    });
    expect(both.words[0]).toContain('About A$100 and under US$1 in');
  });

  it('says the amounts are before tax', () => {
    expect(values(quarterly()).words).toContain('Amounts are before tax.');
  });

  it('joins two payments of one date, and counts the dates past three', () => {
    expect(values([...quarterly(), ...[2024, 2025, 2026].map((year): [string, number] => [`${year}-02-09`, 0.1])])).toMatchObject({ keys: ['8 Feb, about US$35'], dots: 1 });
    const weekly = Array.from({ length: 104 }, (_, week): [string, number] => [new Date(Date.UTC(2026, 11, 21) - week * 7 * 86_400_000).toISOString().slice(0, 10), 0.1]);
    const { keys, dots } = values(weekly);
    // Every Monday from 28 December to 22 March.
    expect(keys).toEqual(['13 dates from 28 Dec, about US$130 in all']);
    expect(dots).toBe(13);
  });
});
