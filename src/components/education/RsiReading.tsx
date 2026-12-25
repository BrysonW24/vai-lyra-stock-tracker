/**
 * One RSI reading on its line from 0 to 100, with the two levels marked (learn-topic-v3.html, the drawing's own
 * fallback: "today's reading alone on a 0 to 100 bar"). The three-month line the drawing leads with needs a daily
 * RSI series, and none is stored yet, so this is drawn in its place.
 *
 * `name` is whose reading it is, as a screen reader hears it ("RSI of LOW", or "A made-up RSI reading" for the
 * sample). A reading that is not a number draws nothing.
 */
export const RSI_OVERSOLD = 30;
export const RSI_OVERBOUGHT = 70;

export function RsiReading({ reading, name }: { reading: number; name: string }) {
  if (!Number.isFinite(reading)) return null;
  const at = Math.min(100, Math.max(0, reading));
  const where = at >= RSI_OVERBOUGHT ? 'at or above 70, overbought' : at <= RSI_OVERSOLD ? 'at or below 30, oversold' : 'between the two levels';
  return (
    <div data-rsi-reading className="pb-[4px] pt-[8px]">
      <div role="img" aria-label={`${name}: ${Math.round(at)} on a line from 0 to 100, ${where}. Oversold is 30, overbought is 70.`} className="relative mx-[8px] h-[28px]">
        <span className="absolute inset-x-0 top-[10px] h-[8px] rounded-full bg-well" />
        {[RSI_OVERSOLD, RSI_OVERBOUGHT].map((level) => (
          <span key={level} data-level={level} className="absolute top-[4px] h-[20px] w-[2px] -translate-x-1/2 bg-ink-3" style={{ left: `${level}%` }} />
        ))}
        <span data-reading className="absolute top-[14px] h-[14px] w-[14px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-panel bg-ink" style={{ left: `${at}%` }} />
      </div>
      <div aria-hidden className="relative mx-[8px] h-[18px] text-xs tabular-nums text-ink-3">
        <span className="absolute left-0">0</span>
        <span className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${RSI_OVERSOLD}%` }}>Oversold 30</span>
        <span className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${RSI_OVERBOUGHT}%` }}>Overbought 70</span>
        <span className="absolute right-0">100</span>
      </div>
    </div>
  );
}
