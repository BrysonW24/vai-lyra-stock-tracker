import { describe, expect, it } from 'vitest';
import { testScore, type PassMark, type ScoreTest, type ScoreTestRow } from '../score-test';
import { gapShowsFrom, LIST_BEAT_FUND, NOT_SHOWN_YET, READING_LIST, RECORD_NOT_PROMISE, scoreVerdict } from '../score-verdict';

/**
 * The verdict is said as plainly for a fail as for a pass (the founder, 24 December 2026: a score that fails
 * its market test is a reading list, not a reason to buy). Each case here is a record the test itself marks,
 * so the words are checked against the mark they describe, never against a mark typed in by hand.
 */
const DAY = 86_400_000;
const START = Date.UTC(2026, 5, 15, 14);

function setup(symbol: string, day: number, returnPct: number, scan: number, index: number): ScoreTestRow {
  return {
    symbol,
    signal_status: 'strong_setup',
    signal_candle_time: new Date(START + day * DAY).toISOString(),
    return_1d: null,
    return_5d: null,
    return_20d: returnPct,
    return_60d: null,
    scan_return_20d: scan,
    index_return_20d: index,
  };
}

/** Every other four-week spell the market falls. `gap` is what setups made over holding, before costs. */
const run = (gapUp: number, gapDown: number, count = 8, perSpell = 5) =>
  Array.from({ length: count }, (_, spell) => {
    const held = spell % 2 ? -5 : 5;
    const gap = (spell % 2 ? gapDown : gapUp) + (spell % 3) * 0.1;
    return Array.from({ length: perSpell }, (_, i) => setup(`S${spell}N${i}`, spell * 28 + i, held + gap, held, held));
  }).flat();

/** The shape of the live record on 24 Dec 2026: level with the scanned list, well ahead of the fund. */
const levelWithList = [1.2, -0.8, 1.0, -0.6, 0.9, -0.5].flatMap((gap, spell) =>
  Array.from({ length: 20 }, (_, i) => setup(`L${spell}N${i}`, spell * 28 + i, 5, 4.7 - gap, 4.7 - [6, 2, 7, 1, 6, 2][spell])),
);

const verdictOf = (rows: ScoreTestRow[]) => {
  const test = testScore(rows);
  return { mark: test.passMark, ...scoreVerdict(test) };
};

describe('scoreVerdict', () => {
  it('says a pass as a record, not a promise, and never calls a passing score a reading list', () => {
    const said = verdictOf(run(3, 3));
    expect(said.mark).toBe('passed');
    expect(said.headline).toBe('The score passes its market test so far.');
    expect(said.lines).toEqual([
      'So far Strong setups have done better than the average stock Lyra scans.',
      'So far Strong setups have done better than a Nasdaq-100 fund.',
      'They were ahead when the Nasdaq-100 rose and when it fell.',
      RECORD_NOT_PROMISE,
    ]);
    expect(said.kind).toBe('info');
  });

  it('calls the Strong list a reading list, first, when setups did worse than holding', () => {
    const said = verdictOf(run(-3, -3));
    expect(said.mark).toBe('not_passed');
    expect(said.headline).toBe('The score has not passed its market test.');
    expect(said.lines[0]).toBe(READING_LIST);
    expect(said.lines).toContain('So far Strong setups have done worse than a Nasdaq-100 fund.');
    expect(said.kind).toBe('caution');
  });

  it('calls it a reading list when enough history shows no gap worth having', () => {
    // After costs: a little ahead when the market rose, a little behind when it fell, level on average.
    const said = verdictOf(run(0.6, 0));
    expect(said.mark).toBe('not_passed');
    expect(said.lines[0]).toBe(READING_LIST);
    expect(said.lines).toContain('So far there is no clear difference between Strong setups and the average stock Lyra scans.');
    expect(said.lines).toContain('So far there is no clear difference between Strong setups and a Nasdaq-100 fund.');
  });

  it('calls it a reading list when costs eat the edge', () => {
    const said = verdictOf(run(0.1, 0.1));
    expect(said.mark).toBe('not_passed');
    expect(said.lines[0]).toBe(READING_LIST);
    expect(said.lines).toContain('So far Strong setups have done worse than the average stock Lyra scans.');
  });

  it('names the kind of market a lead was lost in', () => {
    // Well ahead on average, and behind after costs whenever the market fell.
    const said = verdictOf(run(8, -0.5, 60));
    expect(said.mark).toBe('not_passed');
    expect(said.lines[0]).toBe(READING_LIST);
    expect(said.lines).toContain('So far Strong setups have done better than a Nasdaq-100 fund.');
    expect(said.lines[said.lines.length - 1]).toBe('But they were not ahead of both when the Nasdaq-100 fell.');
  });

  it('claims nothing either way while it is too early', () => {
    const said = verdictOf(levelWithList);
    expect(said.mark).toBe('too_early');
    expect(said.headline).toBe('It is too early to say whether the score passes its market test.');
    expect(said.lines[0]).toBe(NOT_SHOWN_YET);
    expect(said.lines).toContain(LIST_BEAT_FUND);
    expect(said.lines).not.toContain(READING_LIST);
    expect(said.lines).not.toContain(RECORD_NOT_PROMISE);
    expect(said.kind).toBe('info');
  });

  it('does not repeat "too early" for each comparison under a headline that already says it', () => {
    // Three spells: neither comparison can be told yet.
    const said = verdictOf(run(3, 3, 3));
    expect(said.mark).toBe('too_early');
    expect(said.lines).toEqual([NOT_SHOWN_YET]);
  });

  it('says what is missing when setups led in a market that only ever rose', () => {
    const rose = Array.from({ length: 8 }, (_, spell) => Array.from({ length: 5 }, (_, i) => setup(`S${spell}N${i}`, spell * 28 + i, 8 + (spell % 3) * 0.1, 5, 5))).flat();
    const said = verdictOf(rose);
    expect(said.mark).toBe('too_early');
    expect(said.lines[said.lines.length - 1]).toBe('They have not yet been measured in both a rising and a falling market.');
    expect(said.lines).not.toContain(READING_LIST);
  });

  it('has a headline and nothing false to say about a record with no setups', () => {
    const said = verdictOf([]);
    expect(said.mark).toBe('too_early');
    expect(said.lines).toEqual([NOT_SHOWN_YET]);
  });
});

/** The top of Track Record: the verdict in two or three words and the one sentence on what it means. */
describe('the verdict in short', () => {
  const shortOf = (rows: ScoreTestRow[]) => {
    const test = testScore(rows);
    const { short, say, detail } = scoreVerdict(test);
    return { mark: test.passMark, short, say, detail };
  };

  it('says a pass in three words, as what Strong setups have done', () => {
    const said = shortOf(run(3, 3));
    expect(said.mark).toBe('passed');
    expect(said.short).toBe('Passed so far');
    expect(said.say).toBe('Strong setups have beaten the average scanned stock and a Nasdaq-100 fund, after costs.');
    expect(said.detail).toEqual(['They were ahead when the Nasdaq-100 rose and when it fell.', RECORD_NOT_PROMISE]);
  });

  it('says a fail in two words and calls the list a reading list, once', () => {
    const said = shortOf(run(-3, -3));
    expect(said.mark).toBe('not_passed');
    expect(said.short).toBe('Not passed');
    expect(said.say).toBe('The Strong list is a reading list, not a reason to buy.');
    // The whole sentences one tap down name what it lost to, and never repeat the sentence above them.
    expect(said.detail).toEqual(['So far Strong setups have done worse than the average stock Lyra scans.', 'So far Strong setups have done worse than a Nasdaq-100 fund.']);
  });

  it('says the same of an untested score as of a failed one, and claims no result', () => {
    const said = shortOf(levelWithList);
    expect(said.mark).toBe('too_early');
    expect(said.short).toBe('Too early to say');
    expect(said.say).toBe('Until it passes, the Strong list is a reading list, not a reason to buy.');
    expect(said.detail).toContain(LIST_BEAT_FUND);
    expect(said.detail).not.toContain(NOT_SHOWN_YET);
  });

  it('has the short verdict for a record with no setups', () => {
    const said = shortOf([]);
    expect(said.short).toBe('Too early to say');
    expect(said.detail).toEqual([]);
  });
});

/**
 * Lyra-comms's condition for keeping the first count one tap down (24 December 2026): if the two counts ever
 * give different verdicts, the first view's one sentence says so.
 */
describe('when the two counts disagree', () => {
  /** A reply whose first count carries its own mark, as the test returns it. */
  const firstCounted = (rows: ScoreTestRow[], passMark: PassMark): ScoreTest => {
    const test = testScore(rows);
    return { ...test, firstCounting: { ...test.firstCounting!, passMark } as ScoreTest['firstCounting'] };
  };

  it('says a pass did not pass as first counted, in the same one sentence', () => {
    const test = firstCounted(run(3, 3), 'not_passed');
    expect(test.passMark).toBe('passed');
    expect(scoreVerdict(test).say).toBe('Strong setups have beaten the average scanned stock and a Nasdaq-100 fund, after costs, though the score did not pass as the test first counted setups.');
    expect(scoreVerdict(test).short).toBe('Passed so far');
  });

  it('keeps the reading-list sentence on a fail, and adds that the first count passed', () => {
    const test = firstCounted(run(-3, -3), 'passed');
    expect(test.passMark).toBe('not_passed');
    expect(scoreVerdict(test).say).toBe('The Strong list is a reading list, not a reason to buy, though the score passed as the test first counted setups.');
  });

  it('says so while it is too early now and was not at first, and the other way round', () => {
    expect(scoreVerdict(firstCounted(levelWithList, 'passed')).say).toBe('Until it passes, the Strong list is a reading list, not a reason to buy, though the score passed as the test first counted setups.');
    expect(scoreVerdict(firstCounted(run(-3, -3), 'too_early')).say).toBe('The Strong list is a reading list, not a reason to buy, though it was too early to say as the test first counted setups.');
  });

  it('says nothing when both counts give the same verdict, or the reply carries no first mark', () => {
    for (const [rows, mark] of [[run(3, 3), 'passed'], [run(-3, -3), 'not_passed'], [levelWithList, 'too_early']] as const) {
      const same = firstCounted(rows, mark);
      expect(same.passMark).toBe(mark);
      expect(scoreVerdict(same).say).toBe(scoreVerdict(testScore(rows)).say);
      expect(scoreVerdict(same).say).not.toContain('first counted');
    }
    // One sentence, whatever is said.
    expect(scoreVerdict(firstCounted(run(3, 3), 'not_passed')).say.match(/\./g)).toHaveLength(1);
  });
});

describe('gapShowsFrom', () => {
  it('gives the day when it is within a year, and only the month when it is further off', () => {
    expect(gapShowsFrom('2027-04-19', '2026-12-24')).toBe('A gap of 1 point would show from about 19 Apr 2027.');
    expect(gapShowsFrom('2032-08-02', '2026-12-24')).toBe('A gap of 1 point would not show until about Aug 2032.');
  });
});
