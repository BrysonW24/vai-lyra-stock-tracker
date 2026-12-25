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
    expect(apart.words[0]).toContain('About A$100 and $10 in');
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
});
