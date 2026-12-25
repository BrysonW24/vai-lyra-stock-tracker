'use client';

import { useCallback, useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { Action, EmptyState, HeadlineFigure, ListCard, Notice, PlainRow } from '@/components/ScreenKit';
import { Sheet } from '@/components/ScreenKitForms';
import { LogoTile } from '@/components/LogoTile';
import { againstWords, likelyRange, stillLostWords, type AgainstAverage, type BandCount, type FlagBand, type FlagCalibration, type MeasuredFlag, type MiddleGap } from '@/lib/flag-calibration';
import { roundsToNothing } from '@/lib/format';
import { tradingCurrency } from '@/lib/fx';
import { moneyNamed } from '@/lib/money-named';
import { ROUND_TRIP_COST_PCT } from '@/lib/score-test';
import { MIN_SAMPLE_FOR_CONFIDENCE, formatPct } from '@/lib/track-record';

/**
 * Did stronger flags pay? As chart-calibration-v3.html draws it (the founder's yes, 25 Dec 2026): a row for each
 * band of scores, how many of its flags beat the average name over their own same 20 trading days after costs, the
 * dot for that count, a pale bar for its likely range, and a mark at half.
 *
 * Every count shows at every size. A band with too few flags says so and draws no bar (Lyra-comms, 25 Dec 2026),
 * which is the one place this differs from the drawing. The page's verdict stands above it and is not changed by it.
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const withCommas = (n: number): string => n.toLocaleString('en-US');
/** "46 of the 96 times". */
const times = (hits: number, n: number): string => `${withCommas(hits)} of the ${withCommas(n)} times`;

/** "Flags from Jun to Dec 2026", for under the page's name. */
export function flagsWhen({ from, to }: Pick<FlagCalibration, 'from' | 'to'>): string {
  const [first, last] = [from, to].map((day) => ({ month: MONTHS[Number(day.slice(5, 7)) - 1], year: day.slice(0, 4) }));
  if (first.year !== last.year) return `Flags from ${first.month} ${first.year} to ${last.month} ${last.year}`;
  return first.month === last.month ? `Flags in ${last.month} ${last.year}` : `Flags from ${first.month} to ${last.month} ${last.year}`;
}

const COLOUR = { strong: 'bg-series-1', forming: 'bg-series-4' } as const;
type Against = NonNullable<BandCount['againstAverage']>;
const enough = (of: BandCount['againstAverage']): of is Against => of !== null && of.measured >= MIN_SAMPLE_FOR_CONFIDENCE;

/** Why a band has no count. Its flags can be measured and still lack the average name to set them against. */
const noCount = (band: BandCount): string => (band.measured ? 'Average not known yet' : 'None measured yet');

/** Nothing to count at all, said as what is missing: the days, a price to measure by, or the average name. */
function NothingToCount({ strong, days }: { strong: BandCount; days: number }) {
  if (strong.measured) return <EmptyState icon={Clock} line="The average name is not known for these flags yet." />;
  if (strong.waiting < strong.flags) return <EmptyState icon={Clock} line="No flag has been measured yet." />;
  return <EmptyState icon={Clock} line={`No flag is ${days} trading days old yet.`} action={<Action href="/radar">See today&apos;s flags</Action>} />;
}

/** One band: its scores, its count, and the bar. The count is the words; the bar only draws them, so it is silent. */
function BandRow({ band, colour }: { band: FlagBand; colour: keyof typeof COLOUR }) {
  const of = band.againstAverage;
  return (
    <span className="grid gap-[6px] text-sub text-ink-2">
      <span className="flex justify-between gap-[8px]">
        <span>{band.label}</span>
        <span className="whitespace-nowrap font-semibold tabular-nums text-ink">{of ? times(of.beat, of.measured) : noCount(band)}</span>
      </span>
      {enough(of) ? (
        <span aria-hidden data-band-bar className="relative block h-[8px] rounded-full bg-well">
          <span className={`absolute inset-y-0 rounded-full opacity-35 ${COLOUR[colour]}`} style={{ left: `${of.likely.from}%`, width: `${of.likely.to - of.likely.from}%` }} />
          <span className="absolute -inset-y-[5px] left-1/2 -ml-px w-[2px] bg-ink" />
          <span
            className={`absolute top-1/2 h-[12px] w-[12px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-panel ${COLOUR[colour]}`}
            style={{ left: `${(100 * of.beat) / of.measured}%` }}
          />
        </span>
      ) : of ? (
        <span className="text-xs text-ink-3">Too few for a bar yet</span>
      ) : null}
    </span>
  );
}

function Keys() {
  return (
    <ul aria-label="What the bars show" className="flex flex-wrap gap-x-[12px] gap-y-[4px] text-small text-ink-2">
      {[
        ['Counted', 'h-[10px] w-[10px] rounded-full bg-series-1'],
        ['Likely range', 'h-[8px] w-[20px] rounded-full bg-series-1 opacity-35'],
        ['Half', 'h-[12px] w-[2px] bg-ink'],
      ].map(([name, look]) => (
        <li key={name} className="inline-flex min-h-[24px] items-center gap-[6px]">
          <span aria-hidden className={`shrink-0 ${look}`} />
          {name}
        </li>
      ))}
    </ul>
  );
}

/** The chart. `passed` is whether the page's verdict is a pass: without one, a lead between the bands is not proven. */
export function StrongerFlagsCard({ calibration, passed }: { calibration: FlagCalibration; passed: boolean }) {
  const [open, setOpen] = useState<FlagBand | null>(null);
  const { strong, bands, against } = calibration;
  // A reply kept from before the chart was drawn lacks its comparison. It is measured again within minutes.
  if (!against) return null;
  const all = strong.againstAverage;
  const stillLost = stillLostWords(against);
  const waiting = strong.waiting === 1 ? '1 more is waiting for its 20 days' : `${withCommas(strong.waiting)} more are waiting for their 20 days`;
  return (
    <section aria-label="Did stronger flags pay?" className="terminal-panel rounded-panel">
      {!all ? (
        <NothingToCount strong={strong} days={calibration.days} />
      ) : (
        <div className="grid gap-[12px] p-[16px]">
          <div>
            <HeadlineFigure label="Beat the average name" value={`${withCommas(all.beat)} of ${withCommas(all.measured)}`} />
            <p className="mt-[2px] text-body text-ink-2">after {calibration.days} trading days</p>
            <p className="mt-[2px] text-xs text-ink-3">{enough(all) || !strong.waiting ? `Strong flags · half is ${(all.measured / 2).toLocaleString('en-US')}` : waiting}</p>
          </div>
          <p className="text-sub text-ink-2">By score that day</p>
          <ul aria-label="Strong flags by score" className="-my-[6px]">
            {bands.map((band) => (
              <li key={band.label}>
                {band.againstAverage ? (
                  // 6px of its own above and below: 12px between bars as drawn, and at least 44 to press.
                  <button type="button" aria-haspopup="dialog" onClick={() => setOpen(band)} className="block min-h-[46px] w-full py-[6px] text-left">
                    <BandRow band={band} colour="strong" />
                  </button>
                ) : (
                  <div className="py-[6px]">
                    <BandRow band={band} colour="strong" />
                  </div>
                )}
              </li>
            ))}
          </ul>
          {bands.some((band) => enough(band.againstAverage)) ? <Keys /> : null}
          <div className="grid gap-[4px]">
            <p className="text-sub font-semibold text-ink">{againstWords(calibration, passed)}</p>
            {stillLost ? <p className="text-sub text-ink-2">{stillLost}</p> : null}
          </div>
        </div>
      )}
      {open ? <BandSheet key={open.label} band={open} days={calibration.days} against={against} onClose={() => setOpen(null)} /> : null}
    </section>
  );
}

/** Where a likely range sits against half: 1 above it, -1 below it, 0 when it takes half in. */
const side = ({ likely }: Against): number => (likely.from > 50 ? 1 : likely.to < 50 ? -1 : 0);

/** Flags under the Strong line, on the same scale. */
export function NotYetStrongCard({ band }: { band: FlagBand }) {
  const of = band.againstAverage;
  return (
    <section aria-label="Not yet strong" className="terminal-panel rounded-panel grid gap-[8px] px-[16px] py-[12px]">
      <h2 className="text-body font-[650] text-ink">Not yet strong</h2>
      <BandRow band={band} colour="forming" />
      {/* The laptop drawing has the bar alone. */}
      {enough(of) ? <p className="text-sub text-ink-2 xl:hidden">{['Fewer than half of them did.', 'About half of them did.', 'More than half of them did.'][side(of) + 1]}</p> : null}
    </section>
  );
}

function GapRow({ name, gap }: { name: string; gap: MiddleGap | null }) {
  if (!gap) return <PlainRow tall name={name} second="Too few to read yet" />;
  const points = Math.round(gap.points * 10) / 10 || 0;
  return (
    <PlainRow
      tall
      name={name}
      second={`Middle of ${withCommas(gap.n)}`}
      value={`${points > 0 ? '+' : ''}${points.toFixed(1)} points`}
      tone={points > 0 ? 'up' : points < 0 ? 'down' : 'flat'}
    />
  );
}

/** How far ahead the flags that beat the average finished, and how far behind the rest. */
export function ByHowMuchCard({ against, title }: { against: AgainstAverage; title: string }) {
  return (
    <ListCard title={title}>
      <GapRow name="When it beat it" gap={against.ahead} />
      <GapRow name="When it did not" gap={against.behind} />
    </ListCard>
  );
}

/** The likely range of each count, in flags: "38 to 55" of 96. */
export function HowSureIsThis({ bands }: { bands: FlagBand[] }) {
  const read = bands.map((band) => band.againstAverage).filter(enough);
  const [above, below] = [1, -1].map((where) => read.filter((of) => side(of) === where).length);
  const outside = [[below, 'below'], [above, 'above']].flatMap(([n, where]) => (n ? [`${n} of the ${read.length} ranges ${n === 1 ? 'is' : 'are'} ${where} half.`] : [])).join(' ');
  return (
    <div className="grid gap-[8px]">
      <p className="text-sub text-ink-2">The likely range for each count</p>
      <ul aria-label="The likely range for each count">
        {bands.map((band) => {
          const { label, againstAverage: of } = band;
          const range = enough(of) ? likelyRange(of.beat, of.measured, of.measured) : null;
          return (
            <PlainRow
              key={label}
              tall
              name={label}
              second={of ? times(of.beat, of.measured) : noCount(band)}
              value={range ? `${withCommas(range.from)} to ${withCommas(range.to)}` : 'Too few yet'}
            />
          );
        })}
      </ul>
      {read.length ? <p className="text-sub font-semibold text-ink">{outside || 'Every range takes in half.'}</p> : null}
      <p className="text-xs text-ink-3">Flags on one day move together, so the true range is wider.</p>
    </div>
  );
}

const SHOWN = 4;

function FlagRow({ flag, year }: { flag: MeasuredFlag; year: string }) {
  const [, month, date] = flag.day.split('-').map(Number);
  const when = `${date} ${MONTHS[month - 1]}${flag.day.startsWith(year) ? '' : ` ${flag.day.slice(0, 4)}`}`;
  const tone = roundsToNothing(flag.returnPct) ? 'text-ink-3' : flag.returnPct > 0 ? 'text-positive' : 'text-negative-soft';
  return (
    <li className="flex min-h-[52px] items-center gap-[12px] border-t border-line py-[6px] first:border-t-0">
      <LogoTile symbol={flag.symbol} />
      <span className="min-w-0 flex-1">
        <span className="block break-words text-body font-semibold text-ink">{flag.symbol}</span>
        <span className="block text-xs text-ink-3">
          {when} · average {formatPct(flag.averagePct)}
        </span>
      </span>
      <span className="shrink-0 text-right">
        <span className={`block tabular-nums ${flag.price === null ? 'text-xs text-ink-3' : 'text-body font-semibold text-ink'}`}>{flag.price === null ? 'No price kept' : moneyNamed(flag.price, tradingCurrency(flag.symbol))}</span>
        <span className={`block text-xs tabular-nums ${tone}`}>{formatPct(flag.returnPct)}</span>
      </span>
    </li>
  );
}

/** A band pressed: the flags behind its count, newest first. Read only when it is opened. */
function BandSheet({ band, days, against, onClose }: { band: FlagBand; days: number; against: AgainstAverage; onClose: () => void }) {
  const [flags, setFlags] = useState<MeasuredFlag[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [all, setAll] = useState(false);
  const load = useCallback(async () => {
    setFailed(false);
    try {
      const reply = await fetch(`/api/track-record?band=${encodeURIComponent(band.label)}`);
      const body = (await reply.json()) as { ok: boolean; flags?: MeasuredFlag[] };
      if (!reply.ok || !body.ok || !Array.isArray(body.flags)) throw new Error('flags unreadable');
      setFlags(body.flags);
    } catch {
      setFailed(true);
    }
  }, [band.label]);
  useEffect(() => void load(), [load]);

  const of = band.againstAverage!;
  const more = flags && !all ? flags.length - SHOWN : 0;
  const year = String(new Date().getFullYear());
  return (
    <Sheet open title={`Scored ${band.label.replace(/^Under/, 'under')}, after ${days} days`} onClose={onClose}>
      <div className="grid gap-[12px]">
        <p className="text-sub text-ink-2">
          {withCommas(of.beat)} beat it, {withCommas(of.measured - of.beat)} did not.{of.measured >= MIN_SAMPLE_FOR_CONFIDENCE ? '' : ` ${of.measured} is too few to lean on.`}
        </p>
        {failed ? (
          <>
            <Notice kind="trouble" headline="These flags did not load." />
            <Action quiet wide onClick={() => void load()}>Try again</Action>
          </>
        ) : !flags ? (
          <p role="status" className="text-sub text-ink-3">Loading the flags...</p>
        ) : flags.length === 0 ? (
          <p className="text-sub text-ink-3">No flags are listed for this band.</p>
        ) : (
          <>
            <p className="text-xs text-ink-3">The price when flagged, and its change after {days} trading days before {ROUND_TRIP_COST_PCT}% costs.</p>
            <ul aria-label={`Flags scored ${band.label}`}>
              {(all ? flags : flags.slice(0, SHOWN)).map((flag, i) => (
                // A name can be here twice on one day, where two four-week stretches meet.
                <FlagRow key={`${flag.symbol}-${flag.day}-${i}`} flag={flag} year={year} />
              ))}
              {more > 0 ? <PlainRow tall name={`${withCommas(more)} more`} onClick={() => setAll(true)} chevron /> : null}
            </ul>
          </>
        )}
        <ByHowMuchCard against={against} title="All strong flags, by how much" />
      </div>
    </Sheet>
  );
}
