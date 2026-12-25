import { EmptyState } from '@/components/ScreenKit';

/** In a chart's own place until the evening job has stored its first figures. */
export function NoFiguresYet({ name }: { name: string }) {
  return (
    <section aria-label={name} data-no-figures className="terminal-panel min-w-0 rounded-panel p-[16px]">
      <h2 className="text-body font-[650] text-ink">{name}</h2>
      <EmptyState line="No figures yet." second="They are worked out on weekday evenings, after the US market closes." />
    </section>
  );
}
