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
    expect(words).toContain('The score has not passed its market test.');
    // The founder, 24 Dec 2026: a score that fails its test is a reading list, said before which comparison it lost.
    expect(words).toContain('So the Strong list is a reading list, not a reason to buy.');
    expect(words!.indexOf('reading list')).toBeLessThan(words!.indexOf('done worse than'));
    expect(words).toContain('So far Strong setups have done worse than a Nasdaq-100 fund.');
    expect(words).toContain('0.3% comes off for trading costs.');
  });

  it('says it is too early, and when it will not be, on a short scattered history', () => {
    const rows = [...setups(15, 1, 12, 0), ...setups(15, 1, -10, 0).map((row, i) => ({ ...row, symbol: `M${i}`, signal_candle_time: new Date(START + (28 + i) * 86_400_000).toISOString() }))];
    render(<AgainstTheMarket test={testScore(rows)} />);
    // Sentences keeps the last two words of a line together with a no-break space.
    const words = screen.getByRole('status').textContent?.replace(/\u00a0/g, ' ');
    expect(words).toContain('It is too early to say whether the score passes its market test.');
    expect(words).toContain('Until it does, the score is not shown to beat simply holding.');
    expect(words).not.toContain('reading list');
    expect(words).toMatch(/A gap of 1 point would show from about \d+ \w{3} \d{4}\./);
  });

  // The live record on 24 Dec 2026: level with the scanned list, well ahead of the fund.
  const levelWithList = [1.2, -0.8, 1.0, -0.6, 0.9, -0.5].flatMap((gap, spell) =>
    Array.from({ length: 20 }, (_, i): ScoreTestRow => ({
      symbol: `L${spell}N${i}`,
      signal_status: 'strong_setup',
      signal_candle_time: new Date(START + (spell * 28 + i) * 86_400_000).toISOString(),
      return_1d: null, return_5d: null, return_20d: 5, return_60d: null,
      scan_return_20d: 4.7 - gap, index_return_20d: 4.7 - [6, 2, 7, 1, 6, 2][spell],
    })),
  );
  const said = () => screen.getByRole('status').textContent?.replace(/\u00a0/g, ' ') ?? '';

  it('gives the date from the comparison still undecided, and says the lead over the fund is the list\'s', () => {
    render(<AgainstTheMarket test={testScore(levelWithList)} today="2026-12-24" />);
    const words = said();
    expect(words).toContain('It is too early to say whether the score passes its market test.');
    expect(words).toContain('Until it does, the score is not shown to beat simply holding.');
    expect(words).not.toContain('reading list');
    expect(words).toContain('So far there is no clear difference between Strong setups and the average stock Lyra scans.');
    expect(words).toContain('The average scanned stock beat the fund too, so that lead comes from the list, not the score.');
    expect(words).toMatch(/Against the average scanned stock, the history so far could only show a gap of about 1\.\d points\./);
    // 15 Jun 2026 plus eleven four-week stretches. The fund's own date is decades on and is not shown.
    expect(words).toContain('A gap of 1 point would show from about 19 Apr 2027.');
    expect(words).toContain('If no clear gap shows by then, the score does not pass.');
    expect(words.match(/would show from/g)).toHaveLength(1);
  });

  it('promises no date that has already gone', () => {
    render(<AgainstTheMarket test={testScore(levelWithList)} today="2027-06-01" />);
    expect(said()).not.toContain('would show from');
    expect(said()).toContain('could only show a gap of about');
  });

  it('says it passes, with no date and no caveat about the list, when it does', () => {
    const rows = Array.from({ length: 160 }, (_, i): ScoreTestRow => {
      const spell = i % 8;
      const market = spell % 2 ? 2 : -2;
      return {
        symbol: `P${i}`, signal_status: 'strong_setup',
        signal_candle_time: new Date(START + (spell * 28 + (i % 20)) * 86_400_000).toISOString(),
        return_1d: null, return_5d: null, return_20d: market + 3 + spell * 0.05, return_60d: null,
        scan_return_20d: market, index_return_20d: market,
      };
    });
    render(<AgainstTheMarket test={testScore(rows)} today="2026-12-24" />);
    expect(said()).toContain('The score passes its market test so far.');
    expect(said()).toContain('A pass is a record of the past, not a promise.');
    expect(said()).not.toMatch(/would show from|comes from the list|reading list|not shown to beat/);
  });

  it('shows the first counting beside this one, says when it changed, and names the score tested', () => {
    // Each stock comes back in its stretch with a 20-point win the new count leaves out.
    const back = levelWithList.map((row) => ({ ...row, return_20d: 25, signal_candle_time: new Date(Date.parse(row.signal_candle_time!) + 8 * 86_400_000).toISOString() }));
    const once = levelWithList.filter((_, i) => i % 20 < 19);
    render(<AgainstTheMarket test={testScore([...once, ...back.filter((_, i) => i % 20 < 19)])} today="2026-12-24" />);
    const list = screen.getByRole('region', { name: 'Against the market after 20 days' });
    expect(within(list).getByText('Average scanned stock').closest('li')?.textContent).toMatch(/\+0\.2%/);
    expect(said()).toMatch(/As the test first counted setups, the gap was \+10\.2% against the average scanned stock and \+\d+\.\d% against the fund\./);
    expect(said()).toContain('Each stock counts once in each four-week stretch.');
    expect(said()).toContain('That changed on 24 Dec 2026, after some results had been seen.');
    expect(said()).toContain('The scores tested here come from hourly prices.');
    expect(said()).toContain('The score on your screens comes from daily prices.');
  });

  it('describes a reply kept from before the change the way it was counted', () => {
    const { basis: _basis, startedOn: _startedOn, restartedOn: _restartedOn, firstCounting: _firstCounting, ...older } = testScore(levelWithList);
    render(<AgainstTheMarket test={older} today="2026-12-24" />);
    expect(said()).toContain('Each setup counts once, until its stock has been out of the band for 7 days.');
    expect(said()).not.toMatch(/first counted|four-week stretch/);
  });

  it('gives no figure on a handful of setups', () => {
    render(<AgainstTheMarket test={testScore(setups(1, 3, 5, 0))} />);
    expect(screen.getAllByText('3 setups, too few to read yet')).toHaveLength(2);
    // Nor in the line about the first counting, which rests on the same few.
    expect(said()).not.toContain('the gap was');
  });

  it('draws nothing until a setup has a yardstick', () => {
    const { container } = render(<AgainstTheMarket test={testScore(setups(5, 8, 2, null))} />);
    expect(container.textContent).toBe('');
  });
});
