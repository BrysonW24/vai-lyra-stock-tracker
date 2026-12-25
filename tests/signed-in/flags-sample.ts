import type { Page } from '@playwright/test';
import { flagCalibration, flagsBehindBands, type FlagRow } from '../../src/lib/flag-calibration';
import { testScore } from '../../src/lib/score-test';

/** Track Record's reply with made-up companies, counted by the app's own code, for pictures of Did stronger flags pay. */
const DAY = 86_400_000;
const START = Date.UTC(2026, 5, 15, 14, 30);
/** Score, how many of its flags beat the average, and how many there were. */
type Band = [score: number, beat: number, of: number];
export const DRAWN: Band[] = [[92, 46, 96], [87, 37, 95], [82, 47, 112], [77, 126, 254], [66, 254, 586]];
export const FEW: Band[] = [[92, 3, 7], [87, 11, 24], [77, 40, 88], [66, 158, 330]];
/** Stronger flags fell less than the average did: ahead of it, and still a loss. Drawn with `falling`. */
export const LOST: Band[] = [[92, 66, 96], [87, 58, 95], [82, 60, 112], [77, 90, 254], [66, 200, 586]];

/** What goes wrong: every name falls, the page's own read fails once and then never ends, or a band's flags fail or never come. */
interface Trouble {
  falling?: boolean;
  page?: 'fails-then-waits';
  band?: 'fails' | 'waits';
}

function rowsOf(bands: Band[], falling = false): FlagRow[] {
  return bands.flatMap(([score, beat, of]) =>
    Array.from({ length: of }, (_, i) => {
      const beats = i < beat;
      const own = falling ? (beats ? -0.2 - (i % 4) * 0.3 : -2.6 - (i % 5) * 0.3) : beats ? 3 + (i % 9) : -2 - (i % 7);
      return {
        symbol: `S${score}${i}`, signal_status: score >= 75 ? 'strong_setup' : 'watchlist_setup', signal_score: score,
        signal_candle_time: new Date(START + ((i % 5) * 28 + (i % 20)) * DAY).toISOString(),
        return_1d: 0.1, return_5d: 0.4, return_20d: own, return_60d: null, scan_return_20d: falling ? -2 : 1.2, index_return_20d: falling ? -1.8 : 1.6,
        // Some rows were stored before the price was kept.
        entry_price: i % 6 === 5 ? null : 20 + i * 1.37,
      };
    }));
}

export async function serveFlags(page: Page, bands: Band[], trouble: Trouble = {}): Promise<void> {
  const rows = rowsOf(bands, trouble.falling);
  const now = new Date(START + 200 * DAY);
  const behind = flagsBehindBands(rows);
  const horizons = ['1d', '5d', '20d', '60d'].map((horizon) => ({ horizon, n: 557, winRatePct: 53, avgReturnPct: 0.9, medianReturnPct: 0.4, bestPct: 11, worstPct: -8 }));
  const day = (at: number) => new Date(at).toISOString().slice(0, 10);
  let reads = 0;
  await page.route(/\/api\/track-record(\?band=.*)?$/, (route) => {
    const band = new URL(route.request().url()).searchParams.get('band');
    const failed = () => route.fulfill({ status: 500, json: { ok: false } });
    // Not answered at all: the screen is pictured while it waits.
    if (band && trouble.band) return trouble.band === 'fails' ? failed() : undefined;
    if (!band && trouble.page) return reads++ === 0 ? failed() : undefined;
    return route.fulfill({
      json: band
        ? { ok: true, flags: behind[band] ?? [] }
        : {
            ok: true, provenance: 'measured', totalOutcomes: rows.length, signalTypes: ['oversold_recovery'], window: { from: day(START), to: day(Date.now() - DAY) },
            groups: [{ signalStatus: 'strong_setup', totalRows: 557, oldest: day(START), newest: day(Date.now() - DAY), horizons }],
            scoreTest: testScore(rows), calibration: flagCalibration(rows, now), measuredAt: new Date().toISOString(),
          },
    });
  });
}
