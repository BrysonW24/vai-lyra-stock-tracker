import { RangeBar } from '@/components/ScreenKitPlan';
import { ChartKeys, LinesChart, MoveBars, PinShape, type ChartKey } from '@/components/ScreenKitCharts';
import { MarkedChart } from '@/components/ScreenKitMarked';
import { BandChart } from '@/components/ScreenKitShaded';
import { LessonSketch } from '@/components/education/LessonSketch';
import { PriceChart } from '@/components/ScreenKitPrice';
import { PayoffChart } from '@/components/ScreenKitShaded';
import type { LessonPicture } from '@/lib/lessons';

function Drawn({ picture, short }: { picture: LessonPicture; short: boolean }) {
  if (picture.kind === 'line') {
    return <PriceChart points={picture.points} marks={picture.marks} markWords={(mark) => `${picture.unit ?? ''}${mark}`} days={picture.days} label={picture.label} short={short} />;
  }
  if (picture.kind === 'lines') {
    const { level } = picture;
    const lines = picture.lines.map((line, slot) => ({ ...line, slot }));
    const keys: ChartKey[] = lines.map(({ name, slot }) => ({ name, slot }));
    if (level) keys.push({ name: level.name, slot: 'index' });
    return (
      <>
        <LinesChart lines={lines} index={level ? lines[0]!.points.map(() => level.at) : null} days={picture.days} label={picture.label} format={picture.unit === '%' ? undefined : String} />
        <ChartKeys keys={keys} label="Lines in the picture" />
      </>
    );
  }
  if (picture.kind === 'marked') {
    const kind = picture.marks?.[0]?.kind;
    return (
      <>
        <MarkedChart {...picture} />
        {picture.markName && kind ? (
          <p className="mt-[8px] flex items-center gap-[6px] text-small text-ink-2">
            <PinShape kind={kind} />
            {picture.markName}
          </p>
        ) : null}
      </>
    );
  }
  if (picture.kind === 'sketch') {
    return (
      <>
        <LessonSketch size={picture.size} parts={picture.parts} label={picture.label} />
        {picture.keys ? <div className="mt-[8px]"><ChartKeys label="Lines in the picture" keys={picture.keys} /></div> : null}
        {picture.note ? <p className="mt-[8px] text-small text-ink-2">{picture.note.join(' ')}</p> : null}
      </>
    );
  }
  if (picture.kind === 'band') {
    return (
      <>
        <BandChart points={picture.points} band={picture.band} middle={picture.middle} notes={picture.notes} days={picture.days} label={picture.label} format={(price) => `$${price}`} />
        <div className="mt-[8px]"><ChartKeys label="Lines in the picture" keys={picture.keys} /></div>
      </>
    );
  }
  if (picture.kind === 'payoff') {
    const { even } = picture;
    return <PayoffChart points={picture.points} label={picture.label} format={(price) => `$${price}`} result={(result) => `${result < 0 ? '-' : ''}$${Math.abs(result)}`} gain={picture.gain} lose={picture.lose} even={even ? () => even : undefined} across={picture.across} />;
  }
  if (picture.kind === 'moves') {
    return <MoveBars words label={picture.label} rows={picture.rows.map(({ name, value }) => ({ name, value, text: `${value > 0 ? '+' : ''}${value}${picture.unit ?? ''}` }))} />;
  }
  const { mark } = picture;
  return (
    <>
    <ul aria-label={picture.label} className="grid gap-[12px] text-sub text-ink-2">
      {picture.rows.map(({ name, value, text, tone }, place) => (
        <li key={name} className="grid gap-[6px]">
          <span className="flex justify-between gap-[8px]">
            {name} <span className="whitespace-nowrap font-semibold tabular-nums text-ink">{text}</span>
          </span>
          {/* The words above say the same. */}
          <span aria-hidden className="block">
            <RangeBar bare label={text} mark={mark ? { at: mark.at / picture.of, name: mark.name } : null} fills={[{ name, share: value / picture.of, tone: tone ?? (place === picture.rows.length - 1 ? 'accent' : 'quiet') }]} />
          </span>
        </li>
      ))}
    </ul>
    {mark ? (
      <p className="mt-[8px] flex items-center gap-[6px] text-small text-ink-2">
        <span aria-hidden className="h-[14px] w-[2px] bg-ink" />
        {mark.name}
      </p>
    ) : null}
    </>
  );
}

/**
 * A lesson's picture, and the line that says it is made up. `short` draws a price low, for Learn's first card. `bare`
 * leaves the line out, where the page says it under the card.
 */
export function LessonFigure({ picture, short = false, bare = false }: { picture: LessonPicture; short?: boolean; bare?: boolean }) {
  return (
    <figure>
      <Drawn picture={picture} short={short} />
      {bare ? null : <figcaption className="mt-[4px] text-xs text-ink-3">{picture.caption}</figcaption>}
    </figure>
  );
}
