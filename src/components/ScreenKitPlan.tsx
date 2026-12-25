/**
 * Kit pictures for Plan a trade, as mockups/desk-plan-check-v3b.html draws them (the founder, 24 Dec 2026:
 * "can we add any visualisation to the plan a trade", then "approved"): a plan's prices on one line, a share
 * of the account on a track with the reader's limit marked, and a span of time as a few dashes.
 *
 * Green and red say gain and loss here, as on Home's pictures, and each prints its figure in the colour. The
 * caller formats every figure: these pieces place and colour, and work nothing out about a trade. Each
 * picture is one image to a screen reader (`label`). The price line's keys are plain text under it.
 */

/** A price on a `PlanLine`: where it sits, and how it is printed ("$182.40"). */
export type PlanPrice = { price: number; text: string };

/** A side narrower than this share of the line has no room for its figure, so the figure is printed under the picture. */
const SIDE_HOLDS_FIGURE = 0.28;
/** A longer figure needs a wider side: this much of the line a character, measured on a 320px phone. */
const SIDE_A_CHARACTER = 0.03;
/** The room between two sets of words under the line. */
const WORDS_APART = 8;
/** The line stops this far short of each edge, so an end dot is whole; the words under it start at the edge. */
const LINE_INSET = 8;

const usable = (mark: PlanPrice | null | undefined): mark is PlanPrice => Boolean(mark) && Number.isFinite(mark!.price) && mark!.price > 0;
/** A share of the line as CSS, to a tenth of a percent ("32.6%", "50%"). */
const percent = (share: number) => `${Number((Math.min(1, Math.max(0, share)) * 100).toFixed(1))}%`;
const holds = (share: number, figure: string) => share >= Math.max(SIDE_HOLDS_FIGURE, (figure.length + 1) * SIDE_A_CHARACTER);


/**
 * A plan on one price line: a dot for the stop, the buy and the target, each in its true place between the
 * two ends, with its word and price under it. The side from the stop to the buy is shaded as the loss and
 * the side from the buy to the target as the gain, each with its figure printed in it (`loss`, `gain`). A
 * side too narrow for its figure prints it under the picture. When costs use up the gain, `gainIsLoss` draws
 * that side, its figure and the target's dot in the loss colour, so green never sits on a minus. `costs` is the price that covers the cost of
 * buying and selling: a tick on the line, and its words as a key under it.
 *
 * With no target the line runs as far past the buy as the stop is before it, and that side is not shaded;
 * the same the other way with no stop. With neither, the buy sits in the middle of a plain line. A price
 * that is not a number is treated as not given, and so is a stop at or above the buy or a target at or under
 * it: nothing is drawn on the wrong side of the buy. A `costs` price past either end has no tick and keeps
 * its key.
 *
 * The words under the buy sit under its dot while there is room. Near an end they stop beside that end's
 * words, so the three read as one row, Stop, Buy, Target, and never cross or leave the card.
 *
 * `label` is all a screen reader hears of the picture, so it carries the three prices and both figures. The
 * keys under the picture are plain text outside it.
 */
export function PlanLine({
  buy,
  stop,
  target,
  costs,
  loss,
  gain,
  gainIsLoss = false,
  label,
}: {
  buy: PlanPrice;
  stop?: PlanPrice | null;
  target?: PlanPrice | null;
  costs?: PlanPrice | null;
  loss?: string;
  gain?: string;
  /** The figure at the target is below nought once costs are counted. */
  gainIsLoss?: boolean;
  label: string;
}) {
  if (!usable(buy)) return null;
  const below = usable(stop) && stop.price < buy.price ? stop : null;
  const above = usable(target) && target.price > buy.price ? target : null;
  const low = below ? below.price : above ? buy.price - (above.price - buy.price) : buy.price;
  const high = above ? above.price : below ? buy.price + (buy.price - below.price) : buy.price;
  const span = high - low;
  const place = (price: number) => (span > 0 ? (price - low) / span : 0.5);
  const at = place(buy.price);
  const lossInside = Boolean(below && loss && holds(at, loss));
  const gainInside = Boolean(above && gain && holds(1 - at, gain));
  const covered = usable(costs) ? costs : null;
  // On a plain line there is no scale, so the tick sits just past the buy, as drawn.
  const tick = !covered ? null : span > 0 ? (covered.price >= low && covered.price <= high ? place(covered.price) : null) : covered.price >= buy.price ? 0.52 : null;
  // The middle column starts half the buy's words before its dot: a price is about a character a digit wide.
  const half = Math.max('Buy'.length, buy.text.length) / 2;
  const before = `calc(${Number((at * 100).toFixed(1))}% + ${Number((LINE_INSET - 2 * LINE_INSET * at - WORDS_APART).toFixed(1))}px - ${half}ch)`;
  const words = 'whitespace-nowrap';
  const dot = 'absolute top-full h-[10px] w-[10px] -translate-x-1/2 -translate-y-1/2 rounded-full';
  const outside = [below && loss && !lossInside ? { key: 'loss', text: `${loss} at the stop`, tone: 'bg-negative' } : null, above && gain && !gainInside ? { key: 'gain', text: `${gain} at the target`, tone: gainIsLoss ? 'bg-negative' : 'bg-positive' } : null].filter((item) => item !== null);
  return (
    <div data-plan-line>
      <div role="img" aria-label={label}>
        <div className="pt-[4px]" style={{ marginInline: LINE_INSET }}>
          <div className="relative h-[28px] border-b-2 border-line-strong">
            {below ? (
              <span data-plan-side="loss" className="absolute inset-y-0 left-0 grid place-items-center overflow-hidden whitespace-nowrap bg-negative-tint text-small font-semibold tabular-nums text-negative-soft" style={{ width: percent(at) }}>
                {lossInside ? <span data-plan-figure>{loss}</span> : null}
              </span>
            ) : null}
            {above ? (
              <span data-plan-side="gain" className={`absolute inset-y-0 right-0 grid place-items-center overflow-hidden whitespace-nowrap text-small font-semibold tabular-nums ${gainIsLoss ? 'bg-negative-tint text-negative-soft' : 'bg-positive-tint text-positive'}`} style={{ width: percent(1 - at) }}>
                {gainInside ? <span data-plan-figure>{gain}</span> : null}
              </span>
            ) : null}
            {!below && !above ? <span data-plan-side="none" className="absolute inset-0 bg-well" /> : null}
            {tick === null ? null : <span data-plan-costs className="absolute bottom-[-2px] top-[-4px] w-[2px] bg-accent" style={{ left: percent(tick) }} />}
            {below ? <span data-plan-dot="stop" className={`${dot} bg-negative`} style={{ left: '0%' }} /> : null}
            <span data-plan-dot="buy" className={`${dot} bg-ink`} style={{ left: percent(at) }} />
            {above ? <span data-plan-dot="target" className={`${dot} ${gainIsLoss ? 'bg-negative' : 'bg-positive'}`} style={{ left: '100%' }} /> : null}
          </div>
        </div>
        <div data-plan-words className="mt-[8px] grid text-small leading-[1.35] text-ink-3" style={{ gridTemplateColumns: `minmax(max-content, ${before}) max-content minmax(max-content, 1fr)`, columnGap: WORDS_APART }}>
          {below ? (
            <span data-plan-word="stop" className={words}>
              Stop
              <span className="block tabular-nums">{below.text}</span>
            </span>
          ) : (
            <span />
          )}
          <span data-plan-word="buy" className={`${words} text-center`}>
            Buy
            <span className="block tabular-nums">{buy.text}</span>
          </span>
          {above ? (
            <span data-plan-word="target" className={`${words} justify-self-end text-right`}>
              Target
              <span className="block tabular-nums">{above.text}</span>
            </span>
          ) : (
            <span />
          )}
        </div>
      </div>
      {outside.length > 0 || covered ? (
        <p className="mt-[6px] flex flex-wrap gap-x-[12px] gap-y-[4px] text-small text-ink-2">
          {outside.map((item) => (
            <span key={item.key} data-plan-key={item.key} className="inline-flex min-h-[24px] items-center gap-[6px] tabular-nums">
              <span aria-hidden className={`h-[10px] w-[10px] shrink-0 rounded-full ${item.tone}`} />
              {item.text}
            </span>
          ))}
          {covered ? (
            <span data-plan-key="costs" className="inline-flex min-h-[24px] items-center gap-[6px] tabular-nums">
              <span aria-hidden className="h-[10px] w-[10px] shrink-0 rounded-full bg-accent" />
              {covered.text}
            </span>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}

/**
 * One fill of a `RangeBar`: its share of the track (0 to 1) and its look. `quiet` is what is already there, `accent` what
 * is being added. `blue` is how far along, `own` is the first series colour (what happened, against a mark for what was
 * expected). `positive` and `negative` are a gain and a loss, whose words beside the bar say which.
 */
export type RangeFill = {
  name: string;
  share: number;
  tone: keyof typeof FILL;
  /** Its share in words, bold after its name in the key ("CBA.AX 38%"). A fill with one is in the key even when it is the only fill. */
  figure?: string;
};

const FILL = { quiet: 'bg-ink-3', accent: 'bg-accent', blue: 'bg-blue', own: 'bg-series-1', positive: 'bg-positive', negative: 'bg-negative' } as const;
const RANGE_KEY = 'inline-flex min-h-[24px] items-center gap-[6px]';
const RANGE_KEYS = 'flex flex-wrap gap-x-[12px] gap-y-[4px] text-small text-ink-2';

/**
 * A share on a track, as the kit's range rows: fills laid end to end from the left, and an ink mark where a
 * limit sits (`mark.at`, 0 to 1, with a `figure` of its own if it has one). A fill that is drawn is at least 2px wide, and the fills stop at the end of the track. Under it, a key: each fill's name
 * with its colour when there are two or more, then the mark's name ("Limit 10%"). With no fills it draws the
 * empty track and no key, for a share that is not known: the caller says why. `label` is what a screen
 * reader hears of the track. The key is plain text outside it, as under `PlanLine`.
 *
 * As goal-why-b-v3.html draws it: `head` is a name and its figure over the track ("Since 23 Jun", "A$5,100").
 * `mark.known` keeps the mark on an empty track, where nothing has filled it yet but the mark is known. A mark with no
 * name has no key: several bars then share one `RangeKey`.
 */
export function RangeBar({ fills, mark, label, head }: { fills: RangeFill[]; mark?: { at: number; name?: string; figure?: string; known?: boolean } | null; label: string; head?: { name: string; figure: string } }) {
  const shown = fills.filter((fill) => Number.isFinite(fill.share) && fill.share > 0);
  let from = 0;
  const placed = shown.map((fill) => {
    const start = Math.min(1, from);
    from += fill.share;
    return { ...fill, start, width: Math.min(1, from) - start };
  });
  const marked = mark && (shown.length > 0 || mark.known) && Number.isFinite(mark.at) && mark.at >= 0 && mark.at <= 1 ? mark : null;
  const keyed = placed.length > 1 ? placed : placed.filter((fill) => fill.figure);
  return (
    <div data-range-bar>
      {head ? (
        <p data-range-head className="mb-[8px] flex flex-wrap items-baseline justify-between gap-x-[12px] text-sub text-ink-2">
          {head.name} <span className="font-semibold tabular-nums text-ink">{head.figure}</span>
        </p>
      ) : null}
      <div role="img" aria-label={label} className="relative h-[8px] rounded-full bg-well">
        {placed.map((fill, order) => (
          <span
            key={fill.name}
            data-range-fill={fill.name}
            className={`absolute inset-y-0 min-w-[2px] ${FILL[fill.tone]} ${order === 0 ? 'rounded-l-full' : ''} ${order === placed.length - 1 ? 'rounded-r-full' : ''}`}
            style={{ left: percent(fill.start), width: percent(fill.width) }}
          />
        ))}
        {marked ? <span data-range-mark className="absolute bottom-[-5px] top-[-5px] ml-[-1px] w-[2px] bg-ink" style={{ left: percent(marked.at) }} /> : null}
      </div>
      {marked?.name || keyed.length > 0 ? (
        <p className={`mt-[6px] ${RANGE_KEYS}`}>
          {keyed.map((fill) => (
            <FillKey key={fill.name} fill={fill} />
          ))}
          {marked?.name ? <MarkKey name={marked.name} figure={marked.figure} /> : null}
        </p>
      ) : null}
    </div>
  );
}

const KeyFigure = ({ words }: { words?: string }) => (words ? <>{' '}<b className="font-semibold tabular-nums text-ink">{words}</b></> : null);

const FillKey = ({ fill }: { fill: Pick<RangeFill, 'name' | 'tone' | 'figure'> }) => (
  <span className={RANGE_KEY}>
    <span aria-hidden className={`h-[10px] w-[10px] shrink-0 rounded-full ${FILL[fill.tone]}`} />
    {fill.name}
    <KeyFigure words={fill.figure} />
  </span>
);

const MarkKey = ({ name, figure }: { name: string; figure?: string }) => (
  <span className={RANGE_KEY}>
    <span aria-hidden className="h-[14px] w-[2px] shrink-0 bg-ink" />
    {name}
    <KeyFigure words={figure} />
  </span>
);

/** One key for several `RangeBar`s that mean the same thing: what the fill is, where there is one, and what the mark is. */
export function RangeKey({ fill, mark }: { fill?: Pick<RangeFill, 'name' | 'tone'>; mark: string }) {
  return (
    <p data-range-key className={RANGE_KEYS}>
      {fill ? <FillKey fill={fill} /> : null}
      <MarkKey name={mark} />
    </p>
  );
}

/**
 * A span of time as dashes: `from` at the left ("Today"), four short dashes, and `to` at the right in ink
 * ("24 Dec 2027"). It shows that a date is ahead and what it is, nothing more: no dash is on or off, because
 * nothing is in progress. `label` is what a screen reader hears ("The 12-month tax discount starts 24 Dec
 * 2027").
 */
export function SpanDashes({ from, to, label }: { from: string; to: string; label: string }) {
  return (
    <div role="img" aria-label={label} data-span-dashes className="flex items-center gap-[8px] text-small text-ink-3">
      <span className="whitespace-nowrap">{from}</span>
      {[0, 1, 2, 3].map((dash) => (
        <span key={dash} data-span-dash className="h-[4px] min-w-0 flex-1 rounded-full bg-blue" />
      ))}
      <span className="whitespace-nowrap tabular-nums text-ink">{to}</span>
    </div>
  );
}
