import { Tag } from '@/components/ScreenKit';
import { AgainstIndexChart, ChartKeys } from '@/components/ScreenKitCharts';

/** Percent since the start, made up. The last of each is the figure beside its name. */
const SAMPLE = [0, 0, -0.1, -0.1, 0, 0.3, 0.7, 0.4, 0.4, 0.5, 0.8, 1.4, 2.2, 3.1, 4.1, 5.2, 6.3, 7.4, 8.4, 8.6, 8.7, 8.9, 9, 9.2, 9.6, 10, 10.5, 11.1, 11.8, 12.6, 13.4, 14.3, 15, 15.8, 16.5, 17.1, 17.6, 18.1, 18.5, 18.4];
const INDEX = [0, 0.6, 1.2, 1.8, 2.3, 2.8, 3.2, 3.7, 4.1, 4.5, 4.8, 5.1, 5.4, 5.7, 6, 6.3, 6.6, 7, 7.3, 7.7, 8.2, 8.6, 9.1, 9.6, 10.1, 10.6, 11.1, 11.7, 12.2, 12.7, 13.1, 13.6, 14, 14.4, 14.8, 15.1, 15.4, 15.7, 16, 16.3];

/**
 * What a new reader's own card will look like, as join-in-five-v3.html draws it: an example line beside the S&P 500.
 * It is no real person's book, and says so beside its name.
 */
export function WhatYouGet() {
  return (
    <section className="terminal-panel rounded-panel p-4" aria-label="What you get">
      <div className="flex flex-wrap items-center gap-[8px]">
        <h2 className="text-body font-[650] text-ink">What you get</h2>
        <Tag kind="plain">Example, not yours</Tag>
      </div>
      <div className="mt-[12px]">
        <AgainstIndexChart own={SAMPLE} index={INDEX} days={['Mar 2024', '2025', '2026', 'Dec']} label="An example, not yours: up 18.4% since March 2024, against 16.3% for the S&P 500" />
        <ChartKeys label="Lines in the example" keys={[{ name: 'Sample', value: '+18.4%', slot: 'own' }, { name: 'S&P 500', value: '+16.3%', slot: 'index' }]} />
      </div>
    </section>
  );
}
