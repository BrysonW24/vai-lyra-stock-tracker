/**
 * Kit pictures for Plan a trade, as mockups/desk-plan-check-v3b.html draws them (the founder, 24 Dec 2026:
 * "can we add any visualisation to the plan a trade", then "approved"): a plan's prices on one line, and a
 * share of the account on a track with the reader's limit marked.
 *
 * Green and red say gain and loss here, as on Home's pictures, and each prints its figure in the colour. The
 * caller formats every figure: these pieces place and colour, and work nothing out about a trade.
 */

/** A price on a `PlanLine`: where it sits, and how it is printed ("$182.40"). */
export type PlanPrice = { price: number; text: string };

/** A side narrower than this share of the line has no room for its figure, so the figure is printed under the picture. */
const SIDE_HOLDS_FIGURE = 0.28;

const usable = (mark: PlanPrice | null | undefined): mark is PlanPrice => Boolean(mark) && Number.isFinite(mark!.price) && mark!.price > 0;
/** A share of the line as CSS, to a tenth of a percent ("32.6%", "50%"). */
const percent = (share: number) => `${Number((Math.min(1, Math.max(0, share)) * 100).toFixed(1))}%`;

/**
 * A plan on one price line: a dot for the stop, the buy and the target, each in its true place between the
 * two ends, with its word and price under it. The side from the stop to the buy is shaded as the loss and
 * the side from the buy to the target as the gain, each with its figure printed in it (`loss`, `gain`). A
 * side too narrow for its figure prints it under the picture. `costs` is the price that covers the cost of
 * buying and selling: a tick on the line, and its words as a key under it.
 *
 * With no target the line runs as far past the buy as the stop is before it, and that side is not shaded;
 * the same the other way with no stop. With neither, the buy sits in the middle of a plain line. A stop at
 * or above the buy, or a target at or under it, is not drawn. `label` is what a screen reader hears.
 */
export function PlanLine({
  buy,
  stop,
  target,
  costs,
  loss,
  gain,
  label,
}: {
  buy: PlanPrice;
  stop?: PlanPrice | null;
  target?: PlanPrice | null;
  costs?: PlanPrice | null;
  loss?: string;
  gain?: string;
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
  const lossInside = Boolean(below && loss && at >= SIDE_HOLDS_FIGURE);
  const gainInside = Boolean(above && gain && 1 - at >= SIDE_HOLDS_FIGURE);
  const tick = usable(costs) ? (span > 0 ? place(costs.price) : 0.52) : null;
  // The words under the buy stay clear of the words at each end: a price is about a character a digit wide.
  const wide = (mark: PlanPrice | null, word: string) => (mark ? Math.max(word.length, mark.text.length) : 0);
  const half = wide(buy, 'Buy') / 2 + 1;
  const buyWords = `clamp(${(wide(below, 'Stop') + half).toFixed(1)}ch, ${percent(at)}, calc(100% - ${(wide(above, 'Target') + half).toFixed(1)}ch))`;
  const under = 'absolute top-full mt-[8px] whitespace-nowrap text-small leading-[1.35] text-ink-3';
  const dot = 'absolute top-full h-[10px] w-[10px] -translate-x-1/2 -translate-y-1/2 rounded-full';
  const outside = [below && loss && !lossInside ? { key: 'loss', text: `${loss} at the stop`, tone: 'bg-negative' } : null, above && gain && !gainInside ? { key: 'gain', text: `${gain} at the target`, tone: 'bg-positive' } : null].filter((item) => item !== null);
  return (
    <div role="img" aria-label={label} data-plan-line>
      <div className="mx-[8px] pb-[44px] pt-[4px]">
        <div className="relative h-[28px] border-b-2 border-line-strong">
          {below ? (
            <span data-plan-side="loss" className="absolute inset-y-0 left-0 grid place-items-center overflow-hidden bg-negative-tint text-small font-semibold tabular-nums text-negative-soft" style={{ width: percent(at) }}>
              {lossInside ? loss : null}
            </span>
          ) : null}
          {above ? (
            <span data-plan-side="gain" className="absolute inset-y-0 right-0 grid place-items-center overflow-hidden bg-positive-tint text-small font-semibold tabular-nums text-positive" style={{ width: percent(1 - at) }}>
              {gainInside ? gain : null}
            </span>
          ) : null}
          {!below && !above ? <span data-plan-side="none" className="absolute inset-0 bg-well" /> : null}
          {tick === null ? null : <span data-plan-costs className="absolute bottom-[-2px] top-[-4px] w-[2px] bg-accent" style={{ left: percent(tick) }} />}
          {below ? <span data-plan-dot="stop" className={`${dot} bg-negative`} style={{ left: '0%' }} /> : null}
          <span data-plan-dot="buy" className={`${dot} bg-ink`} style={{ left: percent(at) }} />
          {above ? <span data-plan-dot="target" className={`${dot} bg-positive`} style={{ left: '100%' }} /> : null}
          {below ? (
            <span className={`${under} left-[-8px]`}>
              Stop
              <span className="block tabular-nums">{below.text}</span>
            </span>
          ) : null}
          <span className={`${under} -translate-x-1/2 text-center`} style={{ left: buyWords }}>
            Buy
            <span className="block tabular-nums">{buy.text}</span>
          </span>
          {above ? (
            <span className={`${under} right-[-8px] text-right`}>
              Target
              <span className="block tabular-nums">{above.text}</span>
            </span>
          ) : null}
        </div>
      </div>
      {outside.length > 0 || tick !== null ? (
        <p className="flex flex-wrap gap-x-[12px] gap-y-[4px] text-small text-ink-2">
          {outside.map((item) => (
            <span key={item.key} data-plan-key={item.key} className="inline-flex min-h-[24px] items-center gap-[6px] tabular-nums">
              <span className={`h-[10px] w-[10px] shrink-0 rounded-full ${item.tone}`} />
              {item.text}
            </span>
          ))}
          {tick === null ? null : (
            <span data-plan-key="costs" className="inline-flex min-h-[24px] items-center gap-[6px] tabular-nums">
              <span className="h-[10px] w-[10px] shrink-0 rounded-full bg-accent" />
              {costs!.text}
            </span>
          )}
        </p>
      ) : null}
    </div>
  );
}

/** One fill of a `RangeBar`: its share of the track (0 to 1) and its look. `quiet` is what is already there, `accent` what is being added. */
export type RangeFill = { name: string; share: number; tone: 'quiet' | 'accent' };

const FILL = { quiet: 'bg-ink-3', accent: 'bg-accent' } as const;

/**
 * A share on a track, as the kit's range rows: fills laid end to end from the left, and an ink mark where a
 * limit sits (`mark.at`, 0 to 1). The fills stop at the end of the track. Under it, a key: each fill's name
 * with its colour when there are two or more, then the mark's name ("Limit 10%"). With no fills it draws the
 * empty track and no key, for a share that is not known: the caller says why. `label` is what a screen
 * reader hears.
 */
export function RangeBar({ fills, mark, label }: { fills: RangeFill[]; mark?: { at: number; name: string } | null; label: string }) {
  const shown = fills.filter((fill) => Number.isFinite(fill.share) && fill.share > 0);
  let from = 0;
  const placed = shown.map((fill) => {
    const start = Math.min(1, from);
    from += fill.share;
    return { ...fill, start, width: Math.min(1, from) - start };
  });
  const marked = shown.length > 0 && mark && Number.isFinite(mark.at) && mark.at >= 0 && mark.at <= 1 ? mark : null;
  return (
    <div role="img" aria-label={label} data-range-bar>
      <div className="relative h-[8px] rounded-full bg-well">
        {placed.map((fill, order) => (
          <span
            key={fill.name}
            data-range-fill={fill.name}
            className={`absolute inset-y-0 ${FILL[fill.tone]} ${order === 0 ? 'rounded-l-full' : ''} ${order === placed.length - 1 ? 'rounded-r-full' : ''}`}
            style={{ left: percent(fill.start), width: percent(fill.width) }}
          />
        ))}
        {marked ? <span data-range-mark className="absolute bottom-[-5px] top-[-5px] ml-[-1px] w-[2px] bg-ink" style={{ left: percent(marked.at) }} /> : null}
      </div>
      {marked || placed.length > 1 ? (
        <p className="mt-[6px] flex flex-wrap gap-x-[12px] gap-y-[4px] text-small text-ink-2">
          {placed.length > 1
            ? placed.map((fill) => (
                <span key={fill.name} className="inline-flex min-h-[24px] items-center gap-[6px]">
                  <span className={`h-[10px] w-[10px] shrink-0 rounded-full ${FILL[fill.tone]}`} />
                  {fill.name}
                </span>
              ))
            : null}
          {marked ? (
            <span className="inline-flex min-h-[24px] items-center gap-[6px]">
              <span className="h-[14px] w-[2px] shrink-0 bg-ink" />
              {marked.name}
            </span>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}
