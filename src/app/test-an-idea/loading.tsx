import { LoadingWatchdog } from '@/components/LoadingWatchdog';
import { ChartOutline } from '@/components/ScreenKitCharts';

/** The page's shape while its four parts are read: what is being read, then four cards, each the height of its picture. A long wait offers Reload. */
export default function Loading() {
  return (
    <div aria-busy="true" className="mx-auto max-w-3xl space-y-[16px] p-[16px] lg:max-w-[1160px]">
      <p role="status" className="text-sub text-ink-2">Loading your goal, today&apos;s idea and your pretend trades</p>
      <LoadingWatchdog />
      {[0, 1, 2, 3].map((card) => (
        <div key={card} aria-hidden className="terminal-panel rounded-panel p-[16px]">
          <ChartOutline />
        </div>
      ))}
    </div>
  );
}
