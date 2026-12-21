'use client';

/** The two handles' touch box: 44px, centred on the 24px knob drawn under it. */
const HANDLE =
  'pointer-events-none absolute -left-[22px] top-1/2 m-0 h-[44px] w-[calc(100%+44px)] -translate-y-1/2 cursor-pointer appearance-none bg-transparent opacity-0 ' +
  '[&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:h-[44px] [&::-webkit-slider-thumb]:w-[44px] [&::-webkit-slider-thumb]:appearance-none ' +
  '[&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:h-[44px] [&::-moz-range-thumb]:w-[44px] [&::-moz-range-thumb]:border-0';
const KNOB = 'pointer-events-none absolute top-1/2 h-[24px] w-[24px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-blue bg-panel ring-blue-tint';

/**
 * An RSI range on a 0 to 100 line with two handles, as practice-strategy-lab.html draws it over the two
 * number boxes. Each handle is a native slider, so arrow keys and a screen reader work it; neither can
 * pass the other.
 */
export function RsiHandles({ low, high, onLow, onHigh }: { low: number; high: number; onLow: (value: number) => void; onHigh: (value: number) => void }) {
  return (
    <div className="relative mx-[7px] my-[18px] h-[8px] rounded-full bg-well">
      <span aria-hidden className="absolute inset-y-0 rounded-full bg-blue" style={{ left: `${low}%`, right: `${100 - high}%` }} />
      {/* Past the middle the low handle sits on top, so two handles together at 100 can still be parted. */}
      <input
        type="range"
        aria-label="Slide RSI low"
        min={0}
        max={100}
        step={1}
        value={low}
        onChange={(event) => onLow(Math.min(Number(event.target.value), high - 1))}
        className={`peer/low ${HANDLE} ${low > 50 ? 'z-20' : 'z-10'}`}
      />
      <span aria-hidden className={`${KNOB} peer-focus-visible/low:ring-4`} style={{ left: `${low}%` }} />
      <input
        type="range"
        aria-label="Slide RSI high"
        min={0}
        max={100}
        step={1}
        value={high}
        onChange={(event) => onHigh(Math.max(Number(event.target.value), low + 1))}
        className={`peer/high ${HANDLE} z-10`}
      />
      <span aria-hidden className={`${KNOB} peer-focus-visible/high:ring-4`} style={{ left: `${high}%` }} />
    </div>
  );
}
