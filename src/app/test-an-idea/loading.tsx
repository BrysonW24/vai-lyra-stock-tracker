import { ChartOutline } from '@/components/ScreenKitCharts';

/** The page's shape while its four parts are read: four cards, each the height of its picture. */
export default function Loading() {
  return (
    <div role="status" className="mx-auto max-w-3xl space-y-[16px] p-[16px] lg:max-w-[1160px]">
      <span className="sr-only">Loading your goal, today&apos;s idea and your pretend trades</span>
      {[0, 1, 2, 3].map((card) => (
        <div key={card} className="terminal-panel rounded-panel p-[16px]">
          <ChartOutline />
        </div>
      ))}
    </div>
  );
}
