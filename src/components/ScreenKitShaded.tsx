/**
 * Two charts with a shaded part, as kit-charts-payoff-and-band-lyra-draw-7-v3.html draws them: what a trade makes or
 * loses at each end price, and a price inside a band. Upright bars are `ColumnsChart`; a price on its own is `PriceChart`.
 */
import { FootDays, pathOf, scaleFor } from '@/components/ScreenKitCharts';
import { priceMarks } from '@/components/tickers/candles';

/** The plot's height, and the narrowest it is ever drawn: in a card on a 320 phone, 60px kept beside it. All in pixels. */
const PLOT = 176;
const NARROW = 196;
/** A line of 12px words, and the room between words and what they must not touch. */
const TEXT = 16;
const CLEAR = 8;
/** About what 12px words need, for choosing a place. Never a promise: Linux's bold face is an eighth wider, so what is chosen by it must still fit when it is wrong. */
const widthOf = (says: string) => [...says].reduce((wide, letter) => wide + (/[A-Z0-9$+%]/.test(letter) ? 8.2 : /[ ,.:'-]/.test(letter) ? 3.8 : 6.6), 0);
const finite = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value);
const percent = (share: number) => `${Number((share * 100).toFixed(2))}%`;
/** Words lean by their own share of the way across: over their place, and inside the plot at every width. */
const leaning = (share: number) => ({ left: percent(share), transform: `translateX(-${percent(share)})` });

const WORDS = 'absolute bg-panel text-small font-semibold leading-[16px] text-ink';
const FIGURE = 'absolute left-full -translate-y-1/2 whitespace-nowrap pl-[10px] text-small tabular-nums text-ink-3';
const DOT = 'absolute h-[12px] w-[12px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-panel bg-ink';

/** A corner of a payoff line: the end price, what is made or lost there, and words for the foot in place of the price ("Strike $50"). */
export type PayoffPoint = { price: number; result: number; says?: string };

/** Where the line crosses nought, lowest price first. A line that touches nought and turns back has not crossed it. */
export function breakEvens(points: PayoffPoint[]): number[] {
  const found: number[] = [];
  let side = 0;
  points.forEach(({ price, result }, at) => {
    if (result === 0) return;
    const before = points[at - 1];
    if (before && side === -Math.sign(result)) found.push(Number((before.price - (before.result * (price - before.price)) / (result - before.result)).toFixed(6)));
    side = Math.sign(result);
  });
  return found;
}

/**
 * What a trade makes or loses at each price a share could end on: a call, a put, a share sold short. Across is the end
 * price, never dates. `points` are the line's corners, and it runs straight between them; each prints its price along
 * the foot, and one between the ends has a dashed drop to it. The part under nought is shaded as a loss and the part
 * over it as a gain, and each is on its own side of the line at nought, so the colours never say it alone.
 *
 * The break-even is worked out from the corners, so it cannot disagree with the line; `even` changes only its words
 * ("Sold short at $50"). They go where the line is not: beside the dot, or under the chart when there is no room or
 * the line crosses twice. `gain` and `lose` ("Gain grows", "Most it can lose: $3") have a row of their own over and
 * under the plot, at the end where the line is highest or lowest, and long ones wrap. They are the caller's words: take
 * any figure in them from the same corners, or they can disagree with the line.
 *
 * `format` prints a price and `result` a gain or a loss, in six characters or fewer ("-US$20"). `marks` sets the
 * gridlines where the round ones do not suit ([8, 0, -3]). `label` is all a screen reader hears, so it carries the
 * break-even and the most that can be lost. It brings no padding, and draws nothing without two prices.
 */
export function PayoffChart({ points, label, format, result: money, marks: given, gain, lose, even = (price) => `Break even, ${price}`, across }: {
  points: PayoffPoint[];
  label: string;
  format: (price: number) => string;
  result: (result: number) => string;
  marks?: number[];
  gain?: string;
  lose?: string;
  even?: (price: string) => string;
  /** What runs along the foot: "Share price on the end date". */
  across?: string;
}) {
  const known = points.filter(({ price, result }) => finite(price) && finite(result)).sort((a, b) => a.price - b.price);
  const first = known[0];
  const last = known[known.length - 1];
  if (!first || !last || last.price <= first.price) return null;
  const high = Math.max(...known.map(({ result }) => result));
  const low = Math.min(...known.map(({ result }) => result));
  const scale = given?.length ? { marks: given, top: Math.max(0, high, ...given), bottom: Math.min(0, low, ...given) } : scaleFor(low, high);
  const top = scale.top === scale.bottom ? scale.bottom + 1 : scale.top;
  const x = (price: number) => (price - first.price) / (last.price - first.price);
  const y = (result: number) => ((top - result) / (top - scale.bottom)) * PLOT;
  const place = (price: number, result: number) => `${(x(price) * 100).toFixed(2)} ${((y(result) / PLOT) * 100).toFixed(2)}`;
  const nought = y(0);
  // Nought is always printed, and a figure too close to one already printed is not.
  const marks = [0, ...scale.marks].reduce<number[]>((kept, mark) => (kept.every((other) => Math.abs(y(other) - y(mark)) >= TEXT) ? [...kept, mark] : kept), []);

  const crossings = breakEvens(known);
  const corners = [...known, ...crossings.map((price) => ({ price, result: 0 }))].sort((a, b) => a.price - b.price);
  const area = (side: (result: number) => number) => `M${place(first.price, 0)} ${corners.map(({ price, result }) => `L${place(price, side(result))}`).join(' ')} L${place(last.price, 0)} Z`;

  /** The end where the line is at this height: its middle, when it is flat there. */
  const endOf = (height: number) => {
    const there = known.filter(({ result }) => result === height);
    return x((there[0]!.price + there[there.length - 1]!.price) / 2) >= 0.5 ? 'text-right' : 'text-left';
  };

  const says = crossings.length > 0 ? even(crossings.map(format).join(' and ')) : null;
  const cut = says ? says.lastIndexOf(' ') : -1;
  const crossed = x(crossings[0] ?? first.price);
  // Over nought the line is only on the gain's side, and under it only on the loss's, so the other side is empty.
  const lossFirst = (known.find(({ result }) => result !== 0)?.result ?? 0) < 0;
  // The words wrap in the room beside the dot, so a wider face takes one more line and never runs off the side: room is kept for it.
  const spot = says && crossings.length === 1
    ? [[says], ...(cut > 0 ? [[says.slice(0, cut), says.slice(cut + 1)]] : [])]
        .flatMap((rows) => [{ rows, over: true, left: lossFirst }, { rows, over: false, left: !lossFirst }])
        .find(({ rows, over, left }) => (left ? crossed : 1 - crossed) * NARROW >= Math.max(...rows.map(widthOf)) + CLEAR && (over ? nought : PLOT - nought) >= (rows.length + 1) * TEXT + CLEAR)
    : undefined;

  /** Prices along the foot: the ones between the ends first, then each end that has room beside them. */
  const foot = known
    .map(({ price, says: own }, at) => ({ price, says: own ?? format(price), end: at === 0 || at === known.length - 1 }))
    .sort((a, b) => Number(a.end) - Number(b.end))
    .reduce<Array<{ price: number; says: string; from: number; to: number }>>((kept, { price, says: word }) => {
      const from = x(price) * (NARROW - widthOf(word));
      const to = from + widthOf(word);
      return kept.every((other) => to + CLEAR <= other.from || other.to + CLEAR <= from) ? [...kept, { price, says: word, from, to }] : kept;
    }, []);

  return (
    <div data-payoff-chart>
      <div role="img" aria-label={label} className="pr-[60px]">
        {gain ? <p data-shaded-word="gain" className={`pb-[6px] text-small font-semibold leading-[16px] text-ink ${endOf(high)}`}>{gain}</p> : null}
        <div className="relative">
          <div className="relative" style={{ height: PLOT }}>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
              {marks.filter((mark) => mark !== 0).map((mark) => (
                <line key={mark} x1="0" x2="100" y1={(y(mark) / PLOT) * 100} y2={(y(mark) / PLOT) * 100} className="stroke-line" strokeWidth={1} vectorEffect="non-scaling-stroke" />
              ))}
              {low < 0 ? <path data-shade="loss" d={area((result) => Math.min(0, result))} className="fill-negative" opacity={0.16} /> : null}
              {high > 0 ? <path data-shade="gain" d={area((result) => Math.max(0, result))} className="fill-positive" opacity={0.16} /> : null}
              <line x1="0" x2="100" y1={(nought / PLOT) * 100} y2={(nought / PLOT) * 100} className="stroke-line-strong" strokeWidth={1} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
              <path data-line d={`M${known.map(({ price, result }) => place(price, result)).join(' L')}`} fill="none" className="stroke-ink" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            </svg>
            {marks.map((mark) => <span key={mark} data-scale className={FIGURE} style={{ top: y(mark) }}>{money(mark)}</span>)}
          </div>
          {known.slice(1, -1).map(({ price, result }) => (
            <span key={price} data-drop className="absolute bottom-0 border-l border-dashed border-line-strong" style={{ left: percent(x(price)), top: y(result) }} />
          ))}
          {crossings.map((price) => <span key={price} data-even className={DOT} style={{ left: percent(x(price)), top: nought }} />)}
          {spot ? (
            <span
              data-shaded-word="even"
              className={`${WORDS} ${spot.left ? 'text-right' : ''}`}
              style={{ ...(spot.over ? { top: nought - CLEAR, transform: 'translateY(-100%)' } : { top: nought + CLEAR }), ...(spot.left ? { right: percent(1 - crossed), marginRight: CLEAR } : { left: percent(crossed), marginLeft: CLEAR }) }}
            >
              {says}
            </span>
          ) : null}
          {lose ? <p className={`relative py-[6px] text-small font-semibold leading-[16px] text-ink ${endOf(low)}`}><span data-shaded-word="lose" className="bg-panel">{lose}</span></p> : null}
        </div>
        <div className="relative h-[24px] border-t border-line-strong">
          {foot.map(({ price, says: word }) => <span key={price} data-foot-word className="absolute top-[5px] whitespace-nowrap text-small leading-[16px] tabular-nums text-ink-3" style={leaning(x(price))}>{word}</span>)}
        </div>
        {across ? <p data-foot-word className="text-center text-small leading-[16px] text-ink-3">{across}</p> : null}
      </div>
      {says && !spot ? (
        <p aria-hidden data-even-under className="mt-[4px] flex min-h-[24px] items-center gap-[6px] text-small text-ink-2">
          <span className="h-[10px] w-[10px] shrink-0 rounded-full bg-ink" />
          {says}
        </p>
      ) : null}
    </div>
  );
}

/** The band on one day. Null where it is not known, such as the first 19 days of a 20-day average. */
export type BandDay = { low: number; high: number } | null;
/** Words on one day, clear of the band and the price. `dot` marks the price that day ("Outside the band"). */
export type BandNote = { says: string; at: number; side: 'over' | 'under'; dot?: boolean };

/**
 * A price inside a shaded band, such as two usual moves each side of its 20-day average. The price is ink, the band the
 * kit's first blue and `middle` a dashed line in it: name them under the chart with `ChartKeys` (`own`, then slot 0).
 * The lists are the same days, oldest first, null where a figure is not known: nothing is drawn there. The caller works
 * the band out. It is how far the price has strayed, never a limit, so no words here may call it one.
 *
 * `notes` are three at most. Each sits over or under the band and the price for all of the stretch it covers, and two
 * on one side that would meet move apart. The chart takes the room they need. `marks` are the gridlines' prices, round
 * ones when left out. `label` is all a screen reader hears. No padding, and nothing without two prices.
 */
export function BandChart({ points, band, middle, days = [], label, format, marks: given, notes = [] }: {
  points: Array<number | null>;
  band: BandDay[];
  middle?: Array<number | null>;
  days?: string[];
  label: string;
  format: (price: number) => string;
  marks?: number[];
  notes?: BandNote[];
}) {
  if (points.filter(finite).length < 2) return null;
  const on = (at: number) => [points[at], band[at]?.low, band[at]?.high, middle?.[at]].filter(finite);
  const every = points.flatMap((_, at) => on(at));
  const marks = given?.length ? given : priceMarks(Math.min(...every), Math.max(...every));
  const top = Math.max(...every, ...marks);
  const bottom = Math.min(...every, ...marks);
  const end = points.length - 1;
  const y = (price: number) => ((top - price) / (top - bottom || 1)) * PLOT;
  const across = (at: number) => (at / end) * 100;
  const down = (price: number) => (y(price) / PLOT) * 100;

  /** Each unbroken stretch of the band, as one shape: along its top, then back along its foot. */
  const stretches = points.reduce<Array<Array<{ at: number; low: number; high: number }>>>((all, _, at) => {
    const day = band[at];
    if (!day || !finite(day.low) || !finite(day.high)) return all;
    const open = all[all.length - 1];
    if (open && open[open.length - 1]!.at === at - 1) open.push({ at, ...day });
    else all.push([{ at, ...day }]);
    return all;
  }, []).filter((stretch) => stretch.length > 1);
  const shape = (stretch: Array<{ at: number; low: number; high: number }>) =>
    `M${[...stretch.map(({ at, high }) => [at, high] as const), ...[...stretch].reverse().map(({ at, low }) => [at, low] as const)].map(([at, price]) => `${across(at).toFixed(2)} ${down(price).toFixed(2)}`).join(' L')} Z`;

  /** Worked out on the narrowest plot. On a wider one the same words cover less of the line, so they stay clear. */
  const placed = notes.reduce<Array<BandNote & { share: number; from: number; to: number; top: number }>>((all, note) => {
    if (!Number.isInteger(note.at) || note.at < 0 || note.at > end || (note.dot && !finite(points[note.at]))) return all;
    const share = note.at / end;
    const from = share * (NARROW - widthOf(note.says));
    const to = from + widthOf(note.says);
    const under = points.flatMap((_, at) => (((at + 1) / end) * NARROW >= from && ((at - 1) / end) * NARROW <= to ? on(at) : []));
    if (under.length === 0) return all;
    const over = note.side === 'over';
    let at = over ? y(Math.max(...under)) - CLEAR - TEXT : y(Math.min(...under)) + CLEAR;
    // A pixel less than the step below: the same 18 can come back as 17.999999999999996, and words that still met would be moved to the same place for ever.
    const meets = () => all.find((other) => other.side === note.side && from < other.to + CLEAR && other.from < to + CLEAR && Math.abs(at - other.top) < TEXT + 1);
    for (let other = meets(); other; other = meets()) at = over ? other.top - TEXT - 2 : other.top + TEXT + 2;
    return [...all, { ...note, share, from, to, top: at }];
  }, []);
  const above = Math.max(0, ...placed.map((note) => -note.top));
  const below = Math.max(0, ...placed.map((note) => note.top + TEXT - PLOT));

  return (
    <div data-band-chart role="img" aria-label={label} className="pb-[24px] pr-[60px]">
      <div className="relative" style={{ paddingTop: above, paddingBottom: below }}>
        <div className="relative" style={{ height: PLOT }}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
            {marks.map((mark) => <line key={mark} x1="0" x2="100" y1={down(mark)} y2={down(mark)} className="stroke-line" strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
            {stretches.map((stretch) => <path key={stretch[0]!.at} data-band d={shape(stretch)} className="fill-series-1" opacity={0.16} />)}
            {middle ? <path data-line="middle" d={pathOf(middle, across, down)} fill="none" className="stroke-series-1" strokeWidth={1.5} strokeDasharray="4 3" strokeLinejoin="round" vectorEffect="non-scaling-stroke" /> : null}
            <path data-line="price" d={pathOf(points, across, down)} fill="none" className="stroke-ink" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>
          {marks.map((mark) => <span key={mark} data-scale className={FIGURE} style={{ top: y(mark) }}>{format(mark)}</span>)}
          {placed.map(({ says, at, dot, share, top: height }) => (
            <span key={`${says}-${at}`}>
              {dot ? <span data-band-dot className={DOT} style={{ left: percent(share), top: y(points[at]!) }} /> : null}
              <span data-shaded-word="note" className={`${WORDS} whitespace-nowrap`} style={{ top: height, ...leaning(share) }}>{says}</span>
            </span>
          ))}
        </div>
        <FootDays days={days} />
      </div>
    </div>
  );
}
