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
      <ScoreVerdictCard test={test} now={new Date(`${today}T01:00:00Z`)} />
      <HowTheTestWorks test={test} today={today} />
    </>,
  );
// Sentences keeps the last two words of a line together with a no-break space.
const plain = (element: HTMLElement) => element.textContent?.replace(/\u00a0/g, ' ') ?? '';
const card = () => screen.getByRole('region', { name: 'Does the score beat simply holding?' });
const said = () => plain(screen.getByRole('status'));
/** The verdict itself: the first thing in the card, above the picture and the rows. */
const answer = () => plain(within(card()).getAllByRole('listitem')[0]);
const QUESTION = 'Does the score beat simply holding?';

describe('The score verdict', () => {
  it('says a fail first and plainly, then both yardsticks with what they rest on', () => {
    show(testScore(setups(5, 8, -2, 1)));
    const words = plain(card());
    // The founder, 24 Dec 2026: a score that fails its test is a reading list, said before which comparison it lost.
    // Two words and one sentence, and nothing more ("why so much writing", the same day).
    expect(answer()).toBe(`${QUESTION}Not passedThe Strong list is a reading list, not a reason to buy.`);
    expect(words.indexOf('reading list')).toBeLessThan(words.indexOf('Average scanned stock'));
    // Each row: the gap and what it rests on. What each side returned was the same Strong figure twice, so it is one tap down.
    expect(within(card()).getByText('Average scanned stock').closest('li')?.textContent).toMatch(/^Average scanned stock[+-]\d\.\d%40 setups$/);
    expect(within(card()).getByText('Nasdaq-100 fund').closest('li')?.textContent).toMatch(/^Nasdaq-100 fund-\d\.\d%40 setups$/);
    expect(plain(card())).not.toMatch(/less costs|holding \+/);
    // The setups' figure is before costs: only the gap has the 0.3% taken off, and that line sits beside these.
    expect(said()).toMatch(/Nasdaq-100 fund: 40 setups -\d\.\d% before costs, holding \+1\.0%\./);
    expect(said()).toMatch(/Average scanned stock: 40 setups -\d\.\d% before costs, holding [+-]?\d\.\d%\./);
    expect(said()).not.toContain('less costs');
    // One tap down, the same result in whole sentences, with the rules.
    expect(said()).toContain('The score has not passed its market test.');
    expect(said()).toContain('So far Strong setups have done worse than a Nasdaq-100 fund.');
    expect(said()).toContain('0.3% comes off for trading costs.');
  });

  it('says it is too early, and when it will not be, on a short scattered history', () => {
    const rows = [...setups(15, 1, 12, 0), ...setups(15, 1, -10, 0).map((row, i) => ({ ...row, symbol: `M${i}`, signal_candle_time: new Date(START + (28 + i) * 86_400_000).toISOString() }))];
    show(testScore(rows));
    const words = plain(card());
    expect(answer()).toBe(`${QUESTION}Too early to sayUntil it passes, the Strong list is a reading list, not a reason to buy.`);
    expect(words).not.toMatch(/Not passed|Passed so far/);
    // The gap it would take is one tap down, never on the first view.
    expect(words).not.toMatch(/would show|would not show|by then/);
    expect(said()).toContain('It is too early to say whether the score passes its market test.');
    expect(said()).toMatch(/A gap of 1 point would (show from about \d+ \w{3} \d{4}|not show until about \w{3} \d{4})\./);
  });

  describe('the row of dots while it is too early', () => {
    const NOW = new Date('2026-12-25T01:00:00Z');
    const waiting = (over: object = {}): ScoreTest => ({ ...testScore([]), waitingOn: { yardstick: 'scan', detectablePct: 1.4, enoughFrom: '2027-04-19', spells: 6, spellsNeeded: 16, ...over } });
    const draw = (test: ScoreTest) => {
      const { container } = render(<ScoreVerdictCard test={test} now={NOW} />);
      const dots = [...(container.querySelector('[data-verdict-dots]')?.children ?? [])];
      return { words: plain(card()), dots: dots.length, filled: dots.filter((dot) => dot.classList.contains('bg-blue')).length };
    };

    it('fills one dot for each stretch measured, of those the test needs, and says about when', () => {
      const { words, dots, filled } = draw(waiting());
      expect([filled, dots]).toEqual([6, 16]);
      expect(words).toContain('6 of 16 four-week stretches measured');
      expect(words).toContain('Verdict about 19 Apr 2027');
    });

    it('names only the month when that is more than a year off', () => {
      expect(draw(waiting({ enoughFrom: '2028-08-02', spellsNeeded: 30 })).words).toContain('Verdict about Aug 2028');
    });

    it('says the count without dots when there would be too many to read', () => {
      const { words, dots } = draw(waiting({ enoughFrom: '2034-08-02', spellsNeeded: 104 }));
      expect(dots).toBe(0);
      expect(words).toContain('6 of 104 four-week stretches measured');
    });

    it('draws none once there is a verdict, once the day has gone, or on a reply kept from before the counts', () => {
      for (const test of [{ ...waiting(), passMark: 'passed' as const }, waiting({ enoughFrom: '2026-12-01' }), waiting({ spells: undefined, spellsNeeded: undefined }), testScore([])]) {
        const { words, dots } = draw(test);
        expect(dots).toBe(0);
        expect(words).not.toMatch(/stretches measured|Verdict about/);
        cleanup();
      }
    });
  });

  describe('the day it was measured, at the top', () => {
    const NOW = new Date('2026-12-25T01:00:00Z');
    const top = (measuredAt?: string) => {
      render(<ScoreVerdictCard test={testScore(setups(5, 8, -2, 1))} measuredAt={measuredAt} now={NOW} />);
      return answer();
    };
    it('is said beside the verdict', () => {
      expect(top('2026-12-24T12:00:00Z')).toMatch(/not a reason to buy\.Measured 24 Dec$/);
    });
    it('says the measuring has not run since, once that is over two days ago', () => {
      expect(top('2026-12-20T12:00:00Z')).toMatch(/Measured 20 Dec, and the measuring has not run since$/);
      cleanup();
      expect(top('2026-12-23T01:00:00Z')).toMatch(/Measured 23 Dec$/);
    });
    it('is left out when the reply gives no time that can be read', () => {
      expect(top()).not.toContain('Measured');
      cleanup();
      expect(top('soon')).not.toContain('Measured');
    });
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
    // The first view holds one date, as the design review page the founder approved on 25 December 2026 draws it: beside the
    // row of dots. It holds that date once, and still no gap size and no caveat.
    const first = plain(card());
    expect(first).toContain('6 of 10 four-week stretches measuredVerdict about 19 Apr 2027');
    expect(first.replace('Verdict about 19 Apr 2027', '')).not.toMatch(/Apr 2027|could only show|comes from the list|by then/);
    // One tap down, in whole sentences. 15 Jun 2026 plus eleven four-week stretches; the fund's own date is
    // decades on and is not shown.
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
    expect(said()).not.toMatch(/would show from|would not show until|by then/);
    expect(plain(card())).not.toMatch(/Verdict about|2027/);
    expect(said()).toContain('could only show a gap of about');
  });

  it('says a date years away by its month, not its day', () => {
    const test = testScore(levelWithList);
    show({ ...test, waitingOn: { ...test.waitingOn!, enoughFrom: '2032-08-02' } });
    expect(said()).toContain('A gap of 1 point would not show until about Aug 2032.');
    expect(said()).not.toContain('2 Aug 2032');
  });

  it('says when the score changed and the test started again', () => {
    show({ ...testScore(levelWithList), restartedOn: '2027-02-01' });
    expect(said()).toContain('The score changed on 1 Feb 2027, so the test started again.');
    cleanup();
    show({ ...testScore(levelWithList), restartedOn: null });
    expect(said()).not.toMatch(/score changed|started again/);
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
    expect(answer()).toBe(`${QUESTION}Passed so farStrong setups have beaten the average scanned stock and a Nasdaq-100 fund, after costs.`);
    expect(said()).toContain('The score passes its market test so far.');
    expect(said()).toContain('They were ahead when the Nasdaq-100 rose and when it fell.');
    expect(said()).toContain('A pass is a record of the past, not a promise.');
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
    // Which score was tested is said once, on the first card, and not again one tap down.
    expect(plain(card())).toContain('Tested on scores from hourly prices.');
    expect(plain(card())).toContain('Most other screens use daily prices.');
    expect(said()).not.toMatch(/hourly prices|daily prices/);
  });

  it('says on the first view, beside the reading-list line, which score was tested, and nothing when a reply does not say', () => {
    const test = testScore(levelWithList);
    show(test);
    expect(plain(card())).toContain('Tested on scores from hourly prices.');
    expect(plain(card())).toContain('Most other screens use daily prices.');
    cleanup();
    show({ ...test, basis: undefined } as unknown as ScoreTest);
    expect(plain(card())).not.toMatch(/hourly|daily/);
  });

  // Lyra-comms, 24 Dec 2026: the first count may sit one tap down only if the first view says when its verdict differs.
  it('says on the first view, in its one sentence, when the first count gave a different verdict', () => {
    const test = testScore(levelWithList);
    const firstPassed: ScoreTest = { ...test, firstCounting: { ...test.firstCounting!, passMark: 'passed' } as ScoreTest['firstCounting'] };
    show(firstPassed);
    expect(answer()).toBe(`${QUESTION}Too early to sayUntil it passes, the Strong list is a reading list, not a reason to buy, though the score passed as the test first counted setups.`);
    cleanup();
    // The same verdict from both counts: nothing is added, even though a row's gap differs between them.
    show({ ...test, firstCounting: { ...test.firstCounting!, passMark: 'too_early' } as ScoreTest['firstCounting'] });
    expect(answer()).toBe(`${QUESTION}Too early to sayUntil it passes, the Strong list is a reading list, not a reason to buy.`);
  });

  it('describes a reply kept from before the change the way it was counted', () => {
    const { basis: _basis, startedOn: _startedOn, restartedOn: _restartedOn, firstCounting: _firstCounting, ...older } = testScore(levelWithList);
    show(older);
    expect(said()).toContain('Each setup counts once, until its stock has been out of the band for 7 days.');
    expect(said()).not.toMatch(/first counted|four-week stretch/);
  });

  it('says a handful as its count, averages nothing from it, and gives no verdict', () => {
    show(testScore(setups(1, 3, 5, 0)));
    const few = within(card()).getAllByText('3 setups, no average until 20');
    expect(few).toHaveLength(2);
    // No gap is printed beside the count.
    for (const second of few) expect(second.closest('li')?.textContent).not.toMatch(/\d%/);
    expect(answer()).toContain('Too early to say');
    // Nor in the line about the first counting, which rests on the same few.
    expect(said()).not.toContain('the gap was');
  });

  it('claims no result and prints no figure until a setup has a yardstick', () => {
    show(testScore(setups(5, 8, 2, null)));
    const words = plain(card());
    expect(answer()).toContain('Too early to say');
    expect(within(card()).getAllByText('Not measured yet')).toHaveLength(2);
    // No gap and no return is printed ("Nasdaq-100" is the only figure on the card).
    expect(words).not.toMatch(/%|[+-]\d+\.\d/);
  });

  it('never prints a yardstick figure that rounds to nothing as a fall', () => {
    // lyra-reader-2, 24 Dec 2026: a gap of -0.04 printed as "-0.0%". The bars already rounded first; the rows now do too.
    const test = testScore(setups(5, 8, -2, 1));
    const level: ScoreTest = {
      ...test,
      bands: test.bands.map((band) => ({
        ...band,
        horizons: band.horizons.map((row) =>
          band.signalStatus === 'strong_setup' && row.horizon === '20d' && row.scan ? { ...row, scan: { ...row.scan, differencePct: -0.04, yardstickPct: -0.02 } } : row,
        ),
      })),
    };
    show(level);
    expect(within(card()).getByText('Average scanned stock').closest('li')?.textContent).toBe('Average scanned stock0.0%40 setups');
    expect(said()).toMatch(/Average scanned stock: 40 setups -\d\.\d% before costs, holding 0\.0%\./);
    expect(plain(document.body)).not.toContain('-0.0');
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
      expect(plain(card())).toContain('Against the average scanned stockFour weeks a bar, points after costs.');
      expect(plain(card())).not.toMatch(/Latest|Right is ahead/);
    });

    it('never prints a gap that rounds to nothing as a fall', () => {
      show(withStretches([{ from: '2026-06-15', n: 20, differencePct: -0.04 }, { from: '2026-07-13', n: 20, differencePct: 0.9 }]));
      const [level] = within(bars()).getAllByRole('listitem');
      expect(level.textContent).toBe('15 Jun0.0');
      expect(level.querySelector('[data-bar]')).toBeNull();
    });

    it('shows the latest six stretches, says how many there are, and names the year once they cross one', () => {
      // 14 stretches from 15 Jun 2026: the last six run 25 Jan to 14 Jun 2027; the eight before them are not drawn.
      show(withStretches(fourWeekly(14)));
      const rows = within(bars()).getAllByRole('listitem');
      expect(STRETCHES_SHOWN).toBe(6);
      expect(rows.map((row) => row.textContent?.replace(/[+-]\d\.\d$/, ''))).toEqual(['25 Jan', '22 Feb', '22 Mar', '19 Apr', '17 May', '14 Jun']);
      expect(plain(card())).toContain('Latest 6 of 14 four-week bars, points after costs.');
      cleanup();
      // Nine from 15 Jun 2026 end on 25 Jan 2027: the six shown cross the new year, so each name carries its year.
      show(withStretches(fourWeekly(9)));
      const crossing = within(bars()).getAllByRole('listitem');
      expect(crossing[0].textContent).toContain('7 Sep 26');
      expect(crossing[crossing.length - 1].textContent).toContain('25 Jan 27');
    });

    it('shows four weeks with no Strong setup as a dated row with no bar, so a gap in time is seen', () => {
      // The test leaves an empty stretch out of its list: 13 Jul and 10 Aug are missing here.
      show(withStretches([{ from: '2026-06-15', n: 20, differencePct: 1.2 }, { from: '2026-09-07', n: 20, differencePct: -0.8 }]));
      const rows = within(bars()).getAllByRole('listitem');
      expect(rows.map((row) => row.textContent)).toEqual(['15 Jun+1.2', '13 Julnone', '10 Augnone', '7 Sep-0.8']);
      expect(rows.map((row) => row.querySelector('[data-bar]')?.getAttribute('data-bar') ?? null)).toEqual(['up', null, null, 'down']);
    });

    it('leaves out a stretch with no setups, and draws no picture from a reply without stretches', () => {
      show(withStretches([{ from: '2026-06-15', n: 0, differencePct: 0 }, { from: '2026-07-13', n: 20, differencePct: 0.9 }]));
      expect(within(bars()).getAllByRole('listitem')).toHaveLength(1);
      cleanup();
      // A reply cached before the test listed its stretches: the row has no `stretches` at all. The test itself
      // now always lists them, so the older shape is made by hand here.
      const test = testScore(levelWithList);
      const older: ScoreTest = { ...test, bands: test.bands.map((band) => ({ ...band, horizons: band.horizons.map(({ stretches: _dropped, ...row }) => row) })) };
      expect(older.bands.some((band) => band.horizons.some((row) => 'stretches' in row))).toBe(false);
      show(older);
      expect(within(card()).queryByRole('list', { name: /four weeks to a bar/ })).toBeNull();
      expect(plain(card())).not.toMatch(/four-week bars|Four weeks a bar/);
    });
  });
});
