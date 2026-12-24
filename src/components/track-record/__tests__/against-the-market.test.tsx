// @vitest-environment jsdom
/** The verdict on /track-record: the answer first in two or three words, both yardsticks under it, and the whole account one tap down. */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { HowTheTestWorks, ScoreVerdictCard, STRETCHES_SHOWN, type StretchGap } from '@/components/track-record/TrackRecordView';
import { testScore, type ScoreTest, type ScoreTestRow } from '@/lib/score-test';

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

/** The page's two pieces for one result: the card at the top, and How the test works, one tap down. */
const show = (test: ScoreTest, today = '2026-12-24') =>
  render(
    <>
      <ScoreVerdictCard test={test} today={today} />
      <HowTheTestWorks test={test} today={today} />
    </>,
  );
// Sentences keeps the last two words of a line together with a no-break space.
const plain = (element: HTMLElement) => element.textContent?.replace(/\u00a0/g, ' ') ?? '';
const card = () => screen.getByRole('region', { name: 'Does the score beat simply holding?' });
const said = () => plain(screen.getByRole('status'));

describe('The score verdict', () => {
  it('says a fail first and plainly, then both yardsticks with what they rest on', () => {
    show(testScore(setups(5, 8, -2, 1)));
    const words = plain(card());
    expect(words).toContain('Not passed');
    // The founder, 24 Dec 2026: a score that fails its test is a reading list, said before which comparison it lost.
    expect(words).toContain('The Strong list is a reading list, not a reason to buy.');
    expect(words).toContain('8 four-week stretches. Behind the average scanned stock, and behind a Nasdaq-100 fund.');
    expect(words.indexOf('reading list')).toBeLessThan(words.indexOf('Average scanned stock'));
    expect(within(card()).getByText('Average scanned stock').closest('li')?.textContent).toContain('40 setups');
    expect(within(card()).getByText('Nasdaq-100 fund').closest('li')?.textContent).toMatch(/40 setups -\d\.\d% less costs · holding \+1\.0%/);
    // One tap down, the same result in whole sentences, with the rules.
    expect(said()).toContain('The score has not passed its market test.');
    expect(said()).toContain('So far Strong setups have done worse than a Nasdaq-100 fund.');
    expect(said()).toContain('0.3% comes off for trading costs.');
  });

  it('says it is too early, and when it will not be, on a short scattered history', () => {
    const rows = [...setups(15, 1, 12, 0), ...setups(15, 1, -10, 0).map((row, i) => ({ ...row, symbol: `M${i}`, signal_candle_time: new Date(START + (28 + i) * 86_400_000).toISOString() }))];
    show(testScore(rows));
    const words = plain(card());
    expect(words).toContain('Too early to say');
    expect(words).not.toMatch(/Not passed|Passed so far/);
    expect(words).toContain('Until it passes, the Strong list is a reading list, not a reason to buy.');
    expect(words).toContain('2 four-week stretches so far.');
    expect(words).toMatch(/A gap of 1 point would (show from about \d+ \w{3} \d{4}|not show until about \w{3} \d{4})\./);
    expect(said()).toContain('It is too early to say whether the score passes its market test.');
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

  it('gives the date from the comparison still undecided, and says the lead over the fund is the list\'s', () => {
    show(testScore(levelWithList));
    // Under the verdict, the shortest true account.
    const words = plain(card());
    expect(words).toContain('6 four-week stretches so far.');
    // 15 Jun 2026 plus eleven four-week stretches. The fund's own date is decades on and is not shown.
    expect(words).toContain('A gap of 1 point would show from about 19 Apr 2027.');
    expect(words).toContain('If none shows by then, the score does not pass.');
    expect(words).toContain("The lead over the fund is the list's: the average scanned stock beat the fund too.");
    // One tap down, in whole sentences.
    expect(said()).toContain('It is too early to say whether the score passes its market test.');
    expect(said()).toContain('So far there is no clear difference between Strong setups and the average stock Lyra scans.');
    expect(said()).toContain('The average scanned stock beat the fund too, so that lead comes from the list, not the score.');
    expect(said()).toMatch(/Against the average scanned stock, the history so far could only show a gap of about 1\.\d points\./);
    expect(said()).toContain('A gap of 1 point would show from about 19 Apr 2027.');
    expect(said()).toContain('If no clear gap shows by then, the score does not pass.');
    expect(said().match(/would show from/g)).toHaveLength(1);
  });

  it('promises no date that has already gone', () => {
    show(testScore(levelWithList), '2027-06-01');
    expect(plain(card())).not.toMatch(/would show from|would not show until|by then/);
    expect(said()).not.toContain('would show from');
    expect(said()).toContain('could only show a gap of about');
  });

  it('says a date years away by its month, not its day', () => {
    const test = testScore(levelWithList);
    show({ ...test, waitingOn: { ...test.waitingOn!, enoughFrom: '2032-08-02' } });
    expect(plain(card())).toContain('A gap of 1 point would not show until about Aug 2032.');
  });

  it('says when the score changed and the test started again', () => {
    show({ ...testScore(levelWithList), restartedOn: '2027-02-01' });
    expect(plain(card())).toContain('The score changed on 1 Feb 2027, so the test started again.');
    cleanup();
    show({ ...testScore(levelWithList), restartedOn: null });
    expect(plain(card())).not.toMatch(/score changed|started again/);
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
    show(testScore(rows));
    const words = plain(card());
    expect(words).toContain('Passed so far');
    expect(words).toContain('Strong setups have beaten the average scanned stock and a Nasdaq-100 fund, after costs.');
    expect(words).toContain('8 four-week stretches, ahead in rising and in falling markets.');
    expect(words).toContain('A pass is a record of the past, not a promise.');
    expect(said()).toContain('The score passes its market test so far.');
    expect(words + said()).not.toMatch(/would show from|comes from the list|the list's|reading list|not shown to beat/);
  });

  it('shows the first counting beside this one, says when it changed, and names the score tested', () => {
    // Each stock comes back in its stretch with a 20-point win the new count leaves out.
    const back = levelWithList.map((row) => ({ ...row, return_20d: 25, signal_candle_time: new Date(Date.parse(row.signal_candle_time!) + 8 * 86_400_000).toISOString() }));
    const once = levelWithList.filter((_, i) => i % 20 < 19);
    show(testScore([...once, ...back.filter((_, i) => i % 20 < 19)]));
    expect(within(card()).getByText('Average scanned stock').closest('li')?.textContent).toMatch(/\+0\.2%/);
    expect(said()).toMatch(/As the test first counted setups, the gap was \+10\.2% against the average scanned stock and \+\d+\.\d% against the fund\./);
    expect(said()).toContain('Each stock counts once in each four-week stretch.');
    expect(said()).toContain('That changed on 24 Dec 2026, after some results had been seen.');
    expect(said()).toContain('The scores tested here come from hourly prices.');
    expect(said()).toContain('The score on your screens comes from daily prices.');
  });

  it('describes a reply kept from before the change the way it was counted', () => {
    const { basis: _basis, startedOn: _startedOn, restartedOn: _restartedOn, firstCounting: _firstCounting, ...older } = testScore(levelWithList);
    show(older);
    expect(said()).toContain('Each setup counts once, until its stock has been out of the band for 7 days.');
    expect(said()).not.toMatch(/first counted|four-week stretch/);
  });

  it('gives no figure on a handful of setups', () => {
    show(testScore(setups(1, 3, 5, 0)));
    expect(within(card()).getAllByText('3 setups, too few to read yet')).toHaveLength(2);
    expect(plain(card())).toContain('Too early to say');
    expect(plain(card())).toContain('3 Strong setups measured so far, too few to compare.');
  });

  it('claims no result, and no count of nothing, until a setup has a yardstick', () => {
    show(testScore(setups(5, 8, 2, null)));
    const words = plain(card());
    expect(words).toContain('Too early to say');
    expect(words).toContain('No Strong setup can be compared with the market yet.');
    expect(within(card()).getAllByText('Not measured yet')).toHaveLength(2);
    // No gap and no return is printed ("Nasdaq-100" is the only figure on the card).
    expect(words).not.toMatch(/%|[+-]\d+\.\d/);
  });

  describe('the picture', () => {
    const withStretches = (stretches: StretchGap[]): ScoreTest => {
      const test = testScore(levelWithList);
      return { ...test, bands: test.bands.map((band) => ({ ...band, horizons: band.horizons.map((row) => (band.signalStatus === 'strong_setup' && row.horizon === '20d' ? { ...row, stretches } : row)) })) };
    };
    const bars = () => within(card()).getByRole('list', { name: 'Strong setups against the average scanned stock, four weeks to a bar' });
    const fourWeekly = (count: number, from = Date.UTC(2026, 5, 15)): StretchGap[] =>
      Array.from({ length: count }, (_, i) => ({ from: new Date(from + i * 28 * 86_400_000).toISOString().slice(0, 10), n: 20, differencePct: i % 2 ? -0.8 : 1.2 }));

    it('draws one bar for each four weeks, ahead to the right and behind to the left, each with its figure', () => {
      show(withStretches(fourWeekly(3)));
      const rows = within(bars()).getAllByRole('listitem');
      expect(rows.map((row) => row.textContent)).toEqual(['15 Jun+1.2', '13 Jul-0.8', '10 Aug+1.2']);
      expect(rows.map((row) => row.querySelector('[data-bar]')?.getAttribute('data-bar'))).toEqual(['up', 'down', 'up']);
      expect(plain(card())).toContain('Each bar is four weeks, in points after costs. Right is ahead, left is behind.');
      expect(plain(card())).not.toContain('The latest');
    });

    it('never prints a gap that rounds to nothing as a fall', () => {
      show(withStretches([{ from: '2026-06-15', n: 20, differencePct: -0.04 }, { from: '2026-07-13', n: 20, differencePct: 0.9 }]));
      const [level] = within(bars()).getAllByRole('listitem');
      expect(level.textContent).toBe('15 Jun0.0');
      expect(level.querySelector('[data-bar]')).toBeNull();
    });

    it('shows the latest year of stretches, says how many there are, and names the year once they cross one', () => {
      show(withStretches(fourWeekly(STRETCHES_SHOWN + 2)));
      const rows = within(bars()).getAllByRole('listitem');
      expect(rows).toHaveLength(STRETCHES_SHOWN);
      expect(rows[0].textContent).toContain('10 Aug 26');
      expect(rows[rows.length - 1].textContent).toContain('14 Jun 27');
      expect(plain(card())).toContain(`The latest ${STRETCHES_SHOWN} of ${STRETCHES_SHOWN + 2}.`);
    });

    it('leaves out a stretch with no setups, and draws no picture from a reply without stretches', () => {
      show(withStretches([{ from: '2026-06-15', n: 0, differencePct: 0 }, { from: '2026-07-13', n: 20, differencePct: 0.9 }]));
      expect(within(bars()).getAllByRole('listitem')).toHaveLength(1);
      cleanup();
      show(testScore(levelWithList));
      expect(within(card()).queryByRole('list', { name: /four weeks to a bar/ })).toBeNull();
      expect(plain(card())).not.toContain('Each bar is four weeks');
    });
  });
});
