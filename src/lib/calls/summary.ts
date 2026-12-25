/** The call record as the owner reads it: how the price moved after each kind of call. Pure. */

export const HORIZONS = [5, 20, 60] as const;

export interface CallRow {
  id: string;
  symbol: string;
  call: 'exit' | 'trim' | 'wait';
  called_on: string;
  price: number | string;
  /** The exchange day the price is from. Null on a call kept before that was. */
  price_day?: string | null;
  currency: string | null;
  return_5d: number | string | null;
  return_20d: number | string | null;
  return_60d: number | string | null;
}

export interface HorizonRead {
  days: (typeof HORIZONS)[number];
  /** Calls old enough to have this outcome. */
  n: number;
  /** Median price move in percent, or null with none measured. */
  median: number | null;
}

export function summariseCalls(rows: CallRow[]): Array<{ call: CallRow['call']; calls: number; horizons: HorizonRead[] }> {
  return (['exit', 'trim', 'wait'] as const).map((call) => {
    const mine = rows.filter((row) => row.call === call);
    return {
      call,
      calls: mine.length,
      horizons: HORIZONS.map((days) => {
        const moves = mine
          .map((row) => row[`return_${days}d`])
          .filter((value): value is number | string => value !== null)
          .map(Number)
          .filter(Number.isFinite)
          .sort((a, b) => a - b);
        const middle = Math.floor(moves.length / 2);
        const median = !moves.length ? null : moves.length % 2 ? moves[middle] : (moves[middle - 1] + moves[middle]) / 2;
        return { days, n: moves.length, median };
      }),
    };
  });
}
