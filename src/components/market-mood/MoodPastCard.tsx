import { FootDays } from '@/components/ScreenKitCharts';
import { Notice } from '@/components/ScreenKit';
import { SKELETON } from '@/components/phone/Figure';
import { dayLabel } from '@/lib/local-day';
import type { MoodPast } from '@/lib/market-mood/read';

/** Fewer kept closes than this is too short a line to read anything from. */
export const CLOSES_FOR_A_LINE = 10;
/** Kept this long, the line is the past year. A year of closes starts a few days in when it began on a weekend or a holiday. */
const YEAR_DAYS = 355;

const isFigure = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value);
const withoutWeekday = (day: string) => dayLabel(day).replace(/^\S+ /, '');
const signed = (value: number) => `${value > 0 ? '+' : ''}${Math.round(value)}%`;

/** One line in its own box: `top` to `bottom` is its whole height. A day with no figure breaks the line, and a day alone between two of those is a dot. */
function Strip({ name, values, top, bottom, marks, line, dot, wash }: { name: string; values: Array<number | null>; top: number; bottom: number; marks: [at: number, words: string][]; line: string; dot: string; wash?: string }) {
  const x = (at: number) => (values.length > 1 ? (at / (values.length - 1)) * 100 : 0);
  const y = (value: number) => ((top - value) / (top - bottom || 1)) * 100;
  const runs: Array<[number, number][]> = [];
  values.forEach((value, at) => {
    if (!isFigure(value)) return;
    const run = runs.at(-1);
    if (run && run.at(-1)![0] === at - 1) run.push([at, value]);
    else runs.push([[at, value]]);
  });
  const path = (run: [number, number][]) => run.map(([at, value], place) => `${place ? 'L' : 'M'}${x(at).toFixed(1)} ${y(value).toFixed(1)}`).join(' ');
  return (
    <div>
      <p className="mb-[6px] text-small font-semibold text-ink">{name}</p>
      <div className="relative mr-[48px] h-[96px]">
        <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
          {marks.map(([at]) => <line key={at} x1="0" x2="100" y1={y(at)} y2={y(at)} className="stroke-line" strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
          {wash ? runs.map((run) => <path key={`wash-${run[0]![0]}`} d={`${path(run)} L${x(run.at(-1)![0]).toFixed(1)} 100 L${x(run[0]![0]).toFixed(1)} 100 Z`} className={wash} />) : null}
          {runs.filter((run) => run.length > 1).map((run) => <path key={run[0]![0]} data-line={name} d={path(run)} fill="none" className={line} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />)}
        </svg>
        {runs.filter((run) => run.length === 1).map(([day]) => <span key={day![0]} aria-hidden data-dot={name} className={`absolute h-[5px] w-[5px] -translate-x-1/2 -translate-y-1/2 rounded-full ${dot}`} style={{ left: `${x(day![0])}%`, top: `${y(day![1])}%` }} />)}
        {marks.map(([at, words]) => <span key={at} aria-hidden className="absolute left-full -translate-y-1/2 pl-[8px] text-small tabular-nums text-ink-3" style={{ top: `${y(at)}%` }}>{words}</span>)}
      </div>
    </div>
  );
}

/**
 * Where the mood has sat, over the S&P 500 on the same days: one above the other, each on its own scale, never two
 * scales on one picture. Only readings Lyra kept at the time are drawn, so the line starts short and fills in.
 */
export function MoodPastCard({ past }: { past: MoodPast | null }) {
  const first = past?.days[0];
  const last = past?.days.at(-1);
  const kept = past?.readings.filter(isFigure) ?? [];
  const year = Boolean(first && last && Date.parse(last) - Date.parse(first) >= YEAR_DAYS * 86_400_000);
  const start = past?.index?.find(isFigure);
  const moves = start ? past!.index!.map((close) => (isFigure(close) ? (close / start - 1) * 100 : null)) : null;
  const figures = moves?.filter(isFigure) ?? [];
  const high = Math.max(0, ...figures);
  const low = Math.min(0, ...figures);
  const span = high - low;
  // Nought is always marked. An end too close to it to be read beside it is not.
  const marks = ([[high, signed(high)], [0, '0'], [low, signed(low)]] as [number, string][]).filter(([at], place) => place === 1 || (at !== 0 && Math.abs(at) > span * 0.2));
  return (
    <section aria-labelledby="mood-past" className="terminal-panel grid gap-[12px] rounded-card p-[16px]">
      <h2 id="mood-past" className="text-body font-semibold text-ink">{year || !first ? 'The past year' : `Since ${withoutWeekday(first)}`}</h2>
      {!past ? (
        <Notice kind="trouble" headline="The past readings could not be read just now." />
      ) : kept.length < CLOSES_FOR_A_LINE ? (
        <Notice headline={`The line starts once ${CLOSES_FOR_A_LINE} readings are kept.`} lines={[`${kept.length} so far.`, 'Lyra keeps one for each US close.']} />
      ) : (
        <div role="img" aria-label={`Market mood from ${dayLabel(first!)} to ${dayLabel(last!)}: it was ${kept[0]} at the start and ${kept.at(-1)} at the end${figures.length > 1 ? `, while the S&P 500 changed ${signed(figures.at(-1)!)}` : ''}`} className="grid gap-[16px] pb-[24px]">
          <Strip name="Market mood" values={past.readings} top={100} bottom={0} marks={[[100, '100'], [50, '50'], [0, '0']]} line="stroke-series-3" dot="bg-series-3" wash="fill-series-3/20" />
          {figures.length > 1 ? <Strip name="S&P 500" values={moves!} top={high} bottom={low} marks={marks} line="stroke-ink" dot="bg-ink" /> : null}
          <div className="relative -mt-[16px] mr-[48px]"><FootDays days={[`${withoutWeekday(first!)} ${first!.slice(0, 4)}`, withoutWeekday(last!)]} /></div>
        </div>
      )}
      {kept.length >= CLOSES_FOR_A_LINE ? <p className="text-small text-ink-3">{figures.length > 1 ? "Lyra's readings, kept at each close · S&P 500 closes: Yahoo Finance" : "Lyra's readings, kept at each close"}</p> : null}
    </section>
  );
}

/** The card's shape while its figures are read: the same lines of words and the same two strips, so nothing under it moves. */
export function MoodPastOutline() {
  return (
    <div aria-hidden className="terminal-panel grid gap-[12px] rounded-card p-[16px]">
      <p className="text-body font-semibold"><span className={`inline-block h-[12px] w-2/5 ${SKELETON}`} /></p>
      <div className="grid gap-[16px] pb-[24px]">
        {[0, 1].map((strip) => (
          <div key={strip}>
            <p className="mb-[6px] text-small font-semibold"><span className={`inline-block h-[8px] w-1/4 ${SKELETON}`} /></p>
            <span className={`block h-[96px] w-full ${SKELETON}`} />
          </div>
        ))}
      </div>
      <p className="text-small"><span className={`inline-block h-[8px] w-3/5 ${SKELETON}`} /></p>
    </div>
  );
}
