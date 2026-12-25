import { PageHeader } from '@/components/ScreenKitForms';
import { ChartOutline } from '@/components/ScreenKitCharts';

/** The page's shape while the message and its prices are read. */
export default function Loading() {
  return (
    <div role="status" className="mx-auto max-w-3xl space-y-[16px] p-[16px] lg:max-w-[1160px]">
      <span className="sr-only">Loading your goal message</span>
      <PageHeader title="Goal message" backHref="/goal" />
      {[0, 1, 2].map((card) => (
        <div key={card} className="terminal-panel rounded-panel p-[16px]">
          <ChartOutline />
        </div>
      ))}
    </div>
  );
}
