import { Tag } from '@/components/ScreenKit';
import { dayLabel } from '@/lib/local-day';

/** "22 Dec": the day without its weekday, in the months' spelling the rest of the page uses. */
const shortDay = (day: string) => dayLabel(day).replace(/^\S+ /, '');

/**
 * Why a row is one of those another page counted (marks-from-home-v3.html): the kit's plain grey tag, a word and a day,
 * "New · 22 Dec". It is read and never tapped, so it is grey. `heard` is the whole of it for a screen reader, which
 * says what the day is: "New, signed Tue 22 Dec".
 */
export function DayMark({ word, day, heard }: { word: string; day: string; heard: string }) {
  return (
    <span data-day-mark>
      <span aria-hidden className="whitespace-nowrap"><Tag kind="plain">{`${word} · ${shortDay(day)}`}</Tag></span>
      <span className="sr-only">{heard}</span>
    </span>
  );
}

/**
 * The mark's own line inside a row that wraps (`flex flex-wrap`), below the name. Under 375 wide it starts at the row's
 * left edge, under the logo, as the longest mark would not fit beside it. From 375 it lines up with the name.
 */
export function DayMarkLine(mark: Parameters<typeof DayMark>[0]) {
  return <span className="block w-full min-[375px]:pl-[46px]"><DayMark {...mark} /></span>;
}
