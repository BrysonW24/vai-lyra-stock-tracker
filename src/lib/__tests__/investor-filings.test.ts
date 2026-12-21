import { describe, expect, it } from 'vitest';
import { mergeFilings, shareChangePct, type FilingRow } from '@/lib/investor-filings';
import type { Investor } from '@/lib/world-radar';

const roster = (id: string): Investor => ({
  id,
  name: `Manager ${id}`,
  firm: `Firm ${id}`,
  strategy: 's',
  themes: [],
  filingType: '13F',
  filingDate: '2026-05-15',
  periodEnd: '2026-03-31',
  moves: [{ symbol: 'NVDA', name: 'Nvidia', action: 'hold', weightPct: 16.4 }],
});

const filing = (over: Partial<FilingRow> = {}): FilingRow => ({
  manager_id: 'a',
  period_end: '2026-09-30',
  filing_date: '2026-11-16',
  form: '13F-HR',
  positions: [
    { cusip: '1', symbol: 'NVDA', name: 'Nvidia', weight_pct: 0.004, action: 'hold' },
    { cusip: '2', symbol: null, name: 'Iren Limited', weight_pct: 4.051, action: 'reduce' },
  ],
  options: [{ cusip: '1', symbol: 'NVDA', name: 'Nvidia', kind: 'put', pct_of_shares_book: 11.5 }],
  ...over,
});

describe('investor filings', () => {
  it('replaces a hand-typed book with the filing: real dates, share weight, options kept apart', () => {
    const [inv] = mergeFilings([roster('a')], [filing()]);
    expect(inv.source).toBe('sec');
    expect(inv.filingDate).toBe('2026-11-16');
    expect(inv.periodEnd).toBe('2026-09-30');
    const nvda = inv.moves[0];
    expect(nvda.weightPct).toBe(0.004); // the shares are 0.004%, not the 11.5% the puts represent
    expect(nvda.note).toMatch(/put options over shares worth 11\.5% of its share book.*not what the options cost.*not counted in the weight/);
    expect(inv.options?.[0]).toMatchObject({ kind: 'put', pctOfSharesBook: 11.5 });
  });

  it('shows a name with no ticker by name only, and an unknown change as listed', () => {
    const [inv] = mergeFilings([roster('a')], [filing({ positions: [{ cusip: '2', symbol: null, name: 'Iren Limited', weight_pct: 4, action: 'unknown' }] })]);
    expect(inv.moves[0]).toMatchObject({ symbol: '', name: 'Iren Limited', action: 'listed' });
  });

  it('uses the newest quarter, and keeps the hand-typed list, marked, for a manager with no filing', () => {
    const merged = mergeFilings([roster('a'), roster('b')], [filing({ period_end: '2026-06-30', filing_date: '2026-08-14' }), filing()]);
    expect(merged[0].periodEnd).toBe('2026-09-30');
    expect(merged[1].source).toBe('hand-typed');
    expect(merged[1].moves[0].weightPct).toBe(16.4);
  });
});

describe('a name sold down to options', () => {
  it('is not called exited while the filing still reports options on it', () => {
    const row = filing({
      positions: [
        { cusip: 'S', symbol: 'SNDK', name: 'Sandisk', weight_pct: 0, action: 'exit' },
        { cusip: 'G', symbol: 'GONE', name: 'Gone Inc', weight_pct: 0, action: 'exit' },
      ],
      options: [{ cusip: 'S', symbol: 'SNDK', name: 'Sandisk', kind: 'call', pct_of_shares_book: 34.3 }],
    });
    const moves = mergeFilings([roster('a')], [row])[0].moves;
    expect(moves.find((m) => m.symbol === 'SNDK')?.action).toBe('sold_options');
    expect(moves.find((m) => m.symbol === 'SNDK')?.note).toContain('call options');
    expect(moves.find((m) => m.symbol === 'GONE')?.action).toBe('exit');
  });

  it('names what is still held for a worker-marked options_only position', () => {
    const row = filing({
      positions: [{ cusip: 'B', symbol: 'BE', name: 'Bloom Energy', weight_pct: 0, action: 'options_only' }],
      options: [
        { cusip: 'B', symbol: 'BE', name: 'Bloom Energy', kind: 'call', pct_of_shares_book: 73.1 },
        { cusip: 'B', symbol: 'BE', name: 'Bloom Energy', kind: 'put', pct_of_shares_book: 5 },
      ],
    });
    const move = mergeFilings([roster('a')], [row])[0].moves[0];
    expect(move.action).toBe('sold_options');
    expect(move.optionsHeld).toBe('calls and puts');
  });
});

describe('how far a holding changed', () => {
  const change = (action: string, shares: number | null, prev_shares: number | null) =>
    mergeFilings([roster('a')], [filing({ positions: [{ cusip: '1', symbol: 'NVDA', name: 'Nvidia', weight_pct: 4, action, shares, prev_shares }] })])[0]!.moves[0]!.changePct;

  it('is the move in the share count, up or down', () => {
    expect(change('increase', 118, 100)).toBe(18);
    expect(change('reduce', 91, 100)).toBe(-9);
  });

  it('is left out where it would say nothing or mislead: held, new, sold, or no earlier count', () => {
    expect(change('hold', 102, 100)).toBeUndefined();
    expect(change('new', 100, 0)).toBeUndefined();
    expect(change('exit', 0, 100)).toBeUndefined();
    expect(change('increase', 118, null)).toBeUndefined();
  });

  it('is left out when the count doubled or halved, or more: a share split looks the same', () => {
    expect(shareChangePct(1000, 100)).toBeNull();
    expect(shareChangePct(200, 100)).toBeNull();
    expect(shareChangePct(50, 100)).toBeNull();
    expect(shareChangePct(199, 100)).toBe(99);
  });
});
