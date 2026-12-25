import { bandOf, moodWord, PART_WORDS, type Mood } from '@/lib/market-mood/mood';

/**
 * Market mood's pictures, look 1 of market-mood-second-v3.html: a half circle in five steps with the reading in it, and
 * a ring for each part. The colours are a temperature from cool to warm, in the kit's series colours. None of them is
 * the app's red or green, and each mark also carries its number, so no colour says good, bad, buy or sell.
 */
const STEPS = ['stroke-series-7', 'stroke-series-1', 'stroke-series-3', 'stroke-series-4', 'stroke-series-2'] as const;

const spot = (reading: number, middle: number, base: number, radius: number) => {
  const turn = Math.PI * (1 - reading / 100);
  return [middle + radius * Math.cos(turn), base - radius * Math.sin(turn)].map((at) => at.toFixed(1)) as [string, string];
};

/** The five steps, each a little short of its ends so the next one starts clear of it. */
function Steps({ middle, base, radius, width, short, round }: { middle: number; base: number; radius: number; width: number; short: number; round?: boolean }) {
  return STEPS.map((stroke, step) => {
    const [x1, y1] = spot(step * 20 + short, middle, base, radius);
    const [x2, y2] = spot(step * 20 + 20 - short, middle, base, radius);
    return <path key={stroke} data-step={step} d={`M${x1} ${y1} A${radius} ${radius} 0 0 1 ${x2} ${y2}`} fill="none" className={stroke} strokeWidth={width} strokeLinecap={round ? 'round' : 'butt'} />;
  });
}

/** The reading on its arc. The number and the ends are words beside the drawing, so they stay full size at 320. */
export function MoodArc({ reading }: { reading: number }) {
  const [x, y] = spot(reading, 155.5, 134, 118);
  return (
    <div role="img" aria-label={`Market mood is ${reading} out of 100, ${moodWord(reading)}`} className="mx-auto w-full max-w-[311px]">
      <div className="relative">
        <svg viewBox="0 0 311 146" className="block h-auto w-full">
          <Steps middle={155.5} base={134} radius={118} width={18} short={0.84} round />
          <circle data-marker cx={x} cy={y} r={11} className="fill-panel stroke-ink" strokeWidth={3} />
        </svg>
        <span className="absolute inset-x-0 bottom-[8px] text-center text-ink">
          <span className="block text-[34px] font-bold leading-[1.1] tracking-[-0.02em] tabular-nums">{reading}</span>
          <span className="block text-body font-semibold">{moodWord(reading)}</span>
        </span>
      </div>
      <p className="mt-[4px] flex justify-between gap-[8px] text-small text-ink-3">
        <span>0 · Very nervous</span>
        <span>Very confident · 100</span>
      </p>
    </div>
  );
}

/** The arc in a row, 52px wide. The row says the number and the word, so this says nothing. */
export function MoodArcSmall({ reading }: { reading: number }) {
  const [x, y] = spot(reading, 26, 26, 22);
  return (
    <svg aria-hidden viewBox="0 0 52 30" className="h-[30px] w-[52px] shrink-0">
      <Steps middle={26} base={26} radius={22} width={6} short={1.1} />
      <circle cx={x} cy={y} r={4.5} className="fill-panel stroke-ink" strokeWidth={2} />
    </svg>
  );
}

const ROUND = 2 * Math.PI * 17;

/** A ring for each part, filled to its rounded score. A part with no score keeps its place: a broken outline, never a nought. */
export function MoodRings({ parts }: { parts: Mood['parts'] }) {
  return (
    <ul aria-label="Each part's score" className="mx-auto grid w-full max-w-[311px] grid-cols-5 text-center text-small text-ink-3">
      {parts.map(({ part, score }) => {
        const shown = score === null ? null : Math.round(score);
        const { short, name } = PART_WORDS[part];
        return (
          <li key={part} data-part={part}>
            <span className="sr-only">{shown === null ? `${name}, no score` : `${name}, ${shown} out of 100`}</span>
            <span aria-hidden className="relative mx-auto grid h-[44px] w-[44px] place-items-center font-semibold tabular-nums text-ink">
              <svg viewBox="0 0 44 44" className="absolute inset-0 h-full w-full -rotate-90">
                {shown === null ? (
                  <circle data-ring="broken" cx={22} cy={22} r={17} fill="none" className="stroke-line-strong" strokeWidth={6} strokeDasharray="3 4" />
                ) : (
                  <>
                    <circle cx={22} cy={22} r={17} fill="none" className="stroke-well" strokeWidth={6} />
                    <circle data-ring={shown} cx={22} cy={22} r={17} fill="none" className={STEPS[bandOf(shown)]} strokeWidth={6} strokeLinecap="round" strokeDasharray={`${((ROUND * shown) / 100).toFixed(1)} ${ROUND.toFixed(1)}`} />
                  </>
                )}
              </svg>
              <span className="relative">{shown ?? '?'}</span>
            </span>
            <span aria-hidden className="mt-[4px] block">{short}</span>
          </li>
        );
      })}
    </ul>
  );
}
