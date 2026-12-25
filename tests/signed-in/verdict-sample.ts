const DAY = 86_400_000;
/** Six stretches, ahead and behind by turns, in points after costs, as the approved drawing has them. */
const GAPS = [1.2, -0.8, 1, -0.6, 0.9, -0.5];

/** Strong setups over the six four-week stretches before `now`, each with its 20 days run. Made-up companies. */
export function verdictRows(now: number) {
  const start = now - (GAPS.length * 28 + 21) * DAY;
  return GAPS.flatMap((gap, stretch) =>
    Array.from({ length: 20 }, (_, i) => ({
      symbol: `V${stretch}N${i}`, signal_status: 'strong_setup', signal_score: 80,
      signal_candle_time: new Date(start + (stretch * 28 + i) * DAY).toISOString(),
      return_1d: 0.1, return_5d: 0.4, return_20d: 5, return_60d: null, scan_return_20d: 4.7 - gap, index_return_20d: 0.7 - gap, entry_price: 20 + i,
    })),
  );
}
