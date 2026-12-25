import { describe, expect, it } from 'vitest';
import { haveItMeasured, report, staleLabel } from '../../track-record-measured.mjs';

const START = Date.parse('2026-12-28T22:30:00Z');
const MINUTE = 60_000;
const DAY = 86_400_000;

/** The site as the route behaves: it answers with what it keeps, and a new measurement takes 11 seconds behind that. */
function site({ kept, works = true }) {
  let clock = START;
  let ready = null;
  const waits = [];
  return {
    waits,
    now: () => clock,
    wait: async (ms) => { waits.push(ms); clock += ms; },
    ask: async () => {
      if (ready !== null && clock >= ready) { kept = ready; ready = null; }
      if (works && ready === null && (kept === null || clock - kept >= 5 * MINUTE)) ready = clock + 11_000;
      return kept;
    },
  };
}

describe('having the Track Record measured', () => {
  it("comes back with tonight's measurement, not the kept one from Friday", async () => {
    const friday = site({ kept: START - 3 * DAY });
    const measured = await haveItMeasured(friday);
    expect(measured).toBe(START + 11_000);
    expect(report(measured, friday.now())).toBe('Track Record measured 2026-12-28T22:30:11.000Z');
  });

  it("waits out an answer a reader had measured just before tonight's results, then has a new one", async () => {
    const opened = site({ kept: START - 2 * MINUTE });
    expect(await haveItMeasured(opened)).toBeGreaterThanOrEqual(START);
    expect(opened.waits).toEqual([3 * MINUTE + 1000, MINUTE]);
  });

  it('asks once when that ask was itself measured', async () => {
    const first = { asked: 0, waits: 0 };
    const measured = await haveItMeasured({ now: () => START, wait: async () => { first.waits += 1; }, ask: async () => { first.asked += 1; return START; } });
    expect([measured, first]).toEqual([START, { asked: 1, waits: 0 }]);
  });

  it('warns when the measuring keeps failing and the answer is over two days old', async () => {
    const stuck = site({ kept: START - 9 * DAY, works: false });
    expect(report(await haveItMeasured(stuck), stuck.now())).toMatch(/^::warning .*Last measured 2026-12-19T22:30:00\.000Z, over two days ago\./);
  });

  it('does not warn over one missed night, and warns when the site gives no time at all', async () => {
    const missed = site({ kept: START - DAY, works: false });
    expect(report(await haveItMeasured(missed), missed.now())).toBe('Track Record measured 2026-12-27T22:30:00.000Z');
    const down = { now: () => START, wait: async () => {}, ask: async () => null };
    expect(report(await haveItMeasured(down), START)).toMatch(/^::warning .*did not say when/);
  });
});

describe('the line the messages carry about the score', () => {
  const LINE = 'A reading list: not yet shown to beat the average stock.';

  it('is an error on the run the night the score passes with the line still there', () => {
    expect(staleLabel('passed', LINE)).toMatch(/^::error title=Score label::The score has passed its market test, and every message still says "A reading list: not yet shown to beat the average stock\."/);
  });

  it('says nothing while the score has not passed, when the verdict was not read, or once the line is gone', () => {
    for (const mark of ['too_early', 'not_passed', null, undefined]) expect(staleLabel(mark, LINE), String(mark)).toBeNull();
    for (const line of ['', '  ', null, undefined]) expect(staleLabel('passed', line), String(line)).toBeNull();
  });
});
