import type { Page } from '@playwright/test';
import { expect } from '../e2e/support';
import { flagCalibration } from '../../src/lib/flag-calibration';
import { testScore } from '../../src/lib/score-test';
import { phoneFit } from './fall-states';
import { reader } from './session';
import { verdictRows } from './verdict-sample';

/** Track Record while its test still waits, on made-up companies counted by the app's own code: a dot for each stretch. */
export const VERDICT_STATES = [
  {
    name: 'track-record-verdict-waiting', path: '/track-record', user: reader('missed-reader@example.test'), darkToo: true,
    before: async (page: Page) => {
      const now = new Date();
      // Kept as the sample's own type, where every row has a day. A stored row (FlagRow) may have none.
      const rows = verdictRows(now.getTime());
      const day = (row: (typeof rows)[number]) => row.signal_candle_time.slice(0, 10);
      const horizons = ['1d', '5d', '20d', '60d'].map((horizon) => ({ horizon, n: rows.length, winRatePct: 53, avgReturnPct: 0.9, medianReturnPct: 0.4, bestPct: 11, worstPct: -8 }));
      await page.route(/\/api\/track-record$/, (route) => route.fulfill({
        json: {
          ok: true, provenance: 'measured', totalOutcomes: rows.length, signalTypes: ['oversold_recovery'], window: { from: day(rows[0]), to: day(rows[rows.length - 1]) },
          groups: [{ signalStatus: 'strong_setup', totalRows: rows.length, oldest: day(rows[0]), newest: day(rows[rows.length - 1]), horizons }],
          scoreTest: testScore(rows), calibration: flagCalibration(rows, now), measuredAt: now.toISOString(),
        },
      }));
    },
    open: async (page: Page) => {
      const card = page.getByRole('region', { name: 'Does the score beat simply holding?' });
      await expect(card.getByText(/^\d+ of \d+ four-week stretches measured$/)).toBeVisible();
      await phoneFit(page, card);
    },
  },
];
