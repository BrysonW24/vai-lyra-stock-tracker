// @vitest-environment jsdom
/**
 * The tile line, the opened figure's line and "What changed since the last figures": each compares a
 * figure with the reading before it. When the agency left a period out between the two, the line
 * names the earlier period; when they are neighbours the words are as before.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ back: vi.fn(), push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));

import { EconomyReport, digestWords } from '@/components/economy/EconomyReport';
import { secondaryFigure } from '@/components/economy/economy-format';
import { secondLine } from '@/components/economy/figure-words';
import { JUNE_2026, indicator } from '@/lib/economy/__tests__/fixtures';
import { readEconomy } from '@/lib/economy/read';

afterEach(cleanup);

type Point = { period: string; value: number };
/** A figure whose latest and previous are the last two rows of its run, as the snapshot builds it. */
const from = (id: string, history: Point[]) => {
  const latest = history[history.length - 1];
  return indicator(id, { value: latest.value, previous: history[history.length - 2].value, period: latest.period, history });
};

describe('the line under a tile', () => {
  it('a level across a gap says since when; neighbours read as before', () => {
    expect(secondLine(from('unemployment', [{ period: '2026-08', value: 4.2 }, { period: '2026-09', value: 4.5 }]), [])).toEqual({ text: 'Up 0.3 pts', move: 1 });
    expect(secondLine(from('unemployment', [{ period: '2026-07', value: 4.2 }, { period: '2026-09', value: 4.5 }]), [])).toEqual({ text: 'Up 0.3 pts since Jul 2026', move: 1 });
    expect(secondLine(from('savingRatio', [{ period: '2025-Q4', value: 6.5 }, { period: '2026-Q2', value: 6.2 }]), [])).toEqual({ text: 'Down 0.3 pts since Dec qtr 2025', move: -1 });
    expect(secondLine(from('unemployment', [{ period: '2026-07', value: 4.5 }, { period: '2026-09', value: 4.5 }]), [])).toEqual({ text: 'Same as Jul 2026', move: 0 });
  });

  it('a growth rate across a gap names the quarter it moved from', () => {
    expect(secondLine(from('wages', [{ period: '2026-Q1', value: 3.2 }, { period: '2026-Q2', value: 3.4 }]), []).text).toMatch(/^Up from \+?3\.2%$/);
    expect(secondLine(from('wages', [{ period: '2025-Q4', value: 3.2 }, { period: '2026-Q2', value: 3.4 }]), []).text).toMatch(/^Up from \+?3\.2% in Dec qtr 2025$/);
  });

  it('the bond yield says "in a month" only for neighbours, and since when across a gap', () => {
    expect(secondLine(from('bondYield10', [{ period: '2026-10', value: 5.265 }, { period: '2026-11', value: 4.993 }]), []).text).toBe('Down 0.27 pts in a month');
    expect(secondLine(from('bondYield10', [{ period: '2026-09', value: 5.265 }, { period: '2026-11', value: 4.993 }]), []).text).toBe('Down 0.27 pts since Sep 2026');
  });
});

describe('"was X%" beside a figure', () => {
  it('names the earlier period only across a gap', () => {
    expect(secondaryFigure(from('unemployment', [{ period: '2026-08', value: 4.2 }, { period: '2026-09', value: 4.5 }]))).toBe('September 2026 - was 4.2%');
    expect(secondaryFigure(from('unemployment', [{ period: '2026-07', value: 4.2 }, { period: '2026-09', value: 4.5 }]))).toBe('September 2026 - was 4.2% in July 2026');
  });
});

describe('What changed since the last figures', () => {
  const digestFor = (unemployment: Point[], cash: Point[]) => {
    const figures = JUNE_2026.filter((i) => i.id !== 'unemployment' && i.id !== 'cashRate')
      .concat([{ ...from('unemployment', unemployment), direction: 'up' }, { ...from('cashRate', cash), agency: 'RBA', direction: 'flat' }]);
    render(<EconomyReport read={readEconomy(figures)} today="2026-12-18" />);
    return within(screen.getByRole('region', { name: 'What changed since the last figures' }));
  };

  it('neighbours: rose to, from; held at', () => {
    const digest = digestFor([{ period: '2026-08', value: 4.2 }, { period: '2026-09', value: 4.5 }], [{ period: '2026-09', value: 4.6 }, { period: '2026-10', value: 4.6 }]);
    expect(digest.getByText('Unemployment rose to 4.5%, from 4.2%.')).toBeTruthy();
    expect(digest.getByText('Average cash rate held at 4.60%.')).toBeTruthy();
  });

  it('a move of a tenth is "edged" between neighbours and names the earlier month across a gap', () => {
    const cash = [{ period: '2026-09', value: 4.6 }, { period: '2026-10', value: 4.6 }];
    expect(digestFor([{ period: '2026-08', value: 4.4 }, { period: '2026-09', value: 4.5 }], cash).getByText('Unemployment edged up to 4.5%.')).toBeTruthy();
    cleanup();
    expect(digestFor([{ period: '2026-07', value: 4.4 }, { period: '2026-09', value: 4.5 }], cash).getByText('Unemployment rose to 4.5%, from 4.4% in July 2026.')).toBeTruthy();
  });

  it('a left-out month: the line names the month it is compared with', () => {
    const digest = digestFor([{ period: '2026-07', value: 4.2 }, { period: '2026-09', value: 4.5 }], [{ period: '2026-08', value: 4.6 }, { period: '2026-10', value: 4.6 }]);
    expect(digest.getByText('Unemployment rose to 4.5%, from 4.2% in July 2026.')).toBeTruthy();
    expect(digest.getByText('Average cash rate is 4.60%, as it was in August 2026.')).toBeTruthy();
  });

  it('the same reading across a left-out period never says it held in between', () => {
    expect(digestWords(from('unemployment', [{ period: '2026-07', value: 4.5 }, { period: '2026-09', value: 4.5 }]))).toBe('Unemployment is 4.5%, as it was in July 2026.');
    expect(digestWords(from('savingRatio', [{ period: '2025-Q4', value: 6.2 }, { period: '2026-Q2', value: 6.2 }]))).toBe('Household saving is 6.2% of income, as it was in December quarter 2025.');
    expect(digestWords(from('savingRatio', [{ period: '2026-Q1', value: 6.2 }, { period: '2026-Q2', value: 6.2 }]))).toBe('Household saving held at 6.2% of income.');
  });
});
