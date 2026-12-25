import { PlainRow } from '@/components/ScreenKit';
import { RangeBar } from '@/components/ScreenKitPlan';
import { barScale, whyTitle, type PathNow } from '@/lib/goal-why';

/**
 * Ahead or behind in Home's goal card, as goal-why-b-v3.html draws it: how far the reader has come since their path
 * started, on a bar with a mark where the path is, and a row that opens why. Blue either way: being behind is neutral.
 * On the first day there is nothing to compare, so only the row is drawn. `words` is what a screen reader hears of the bar.
 */
export function PathBar({ path, words, money }: { path: PathNow; words: string; money: (value: number) => string }) {
  const full = barScale([path.since], [path.pathSince]);
  return (
    <div data-goal-path={path.firstDay ? 'first-day' : path.status} className="grid gap-[4px] pt-[8px]">
      {path.firstDay ? null : (
        <RangeBar
          head={{ name: `Since ${path.from}`, figure: money(path.since) }}
          fills={[{ name: 'So far', share: path.since / full, tone: 'blue' }]}
          mark={{ at: path.pathSince / full, name: 'Your path', known: true }}
          label={words}
        />
      )}
      <ul>
        <PlainRow tall chevron name={whyTitle(path)} value={path.firstDay || path.status === 'on_path' ? undefined : money(Math.abs(path.gap))} href="/goal/why" />
      </ul>
    </div>
  );
}
