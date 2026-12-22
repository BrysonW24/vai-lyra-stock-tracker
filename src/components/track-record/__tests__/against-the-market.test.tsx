// @vitest-environment jsdom
/** "Against the market" on /track-record: both yardsticks, one plain result, and nothing at all until something is measured. */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { AgainstTheMarket } from '@/components/track-record/TrackRecordView';
import { testScore, type ScoreTestRow } from '@/lib/score-test';

afterEach(cleanup);

const START = Date.UTC(2026, 5, 15, 14);
const setups = (perSpell: number, spells: number, returnPct: number, held: number | null): ScoreTestRow[] =>
  Array.from({ length: perSpell * spells }, (_, i) => {
    const spell = i % spells;
    return {
      symbol: `N${i}`,
      signal_status: 'strong_setup',
      signal_candle_time: new Date(START + (spell * 28 + (i % 20)) * 86_400_000).toISOString(),
      return_1d: null, return_5d: null, return_20d: returnPct + spell * 0.1, return_60d: null,
      scan_return_20d: held, index_return_20d: held,
    };
  });

describe('AgainstTheMarket', () => {
  it('shows both yardsticks with what they rest on, and a loss in plain words', () => {
    render(<AgainstTheMarket test={testScore(setups(5, 8, -2, 1))} />);
    const list = screen.getByRole('region', { name: 'Against the market after 20 days' });
    expect(within(list).getByText('Average scanned stock').closest('li')?.textContent).toContain('40 setups');
    expect(within(list).getByText('Nasdaq-100 fund').closest('li')?.textContent).toMatch(/40 setups -\d\.\d% less costs · holding \+1\.0%/);
    // Sentences keeps the last two words of a line together with a no-break space.
    const words = screen.getByRole('status').textContent?.replace(/\u00a0/g, ' ');
    expect(words).toContain('The score has not passed its test.');
    expect(words).toContain('So far Strong setups have done worse than a Nasdaq-100 fund.');
    expect(words).toContain('0.3% comes off for trading costs.');
  });

  it('says it is too early, and when it will not be, on a short scattered history', () => {
    const rows = [...setups(15, 1, 12, 0), ...setups(15, 1, -10, 0).map((row, i) => ({ ...row, symbol: `M${i}`, signal_candle_time: new Date(START + (28 + i) * 86_400_000).toISOString() }))];
    render(<AgainstTheMarket test={testScore(rows)} />);
    // Sentences keeps the last two words of a line together with a no-break space.
    const words = screen.getByRole('status').textContent?.replace(/\u00a0/g, ' ');
    expect(words).toContain('It is too early to say whether the score works.');
    expect(words).toMatch(/A gap of 1 point would show from about \d+ \w{3} \d{4}\./);
  });

  it('gives no figure on a handful of setups', () => {
    render(<AgainstTheMarket test={testScore(setups(1, 3, 5, 0))} />);
    expect(screen.getAllByText('3 setups, too few to read yet')).toHaveLength(2);
  });

  it('draws nothing until a setup has a yardstick', () => {
    const { container } = render(<AgainstTheMarket test={testScore(setups(5, 8, 2, null))} />);
    expect(container.textContent).toBe('');
  });
});
