import { FlaskConical } from 'lucide-react';

/**
 * The label for hand-written content. It sits ABOVE the rows, because a footnote under a long list
 * is read after the numbers have already been believed. `DataSourceBanner` is for surfaces that
 * switch between live and sample; this is for ones that are always written by hand.
 */
export function SampleNote({ label = 'Sample data', children }: { label?: string; children: React.ReactNode }) {
  return (
    <div role="note" className="flex items-start gap-2 rounded-cell border border-accent-border bg-accent-tint px-2.5 py-1.5">
      <FlaskConical size={13} className="mt-0.5 shrink-0 text-accent" />
      <p className="text-xs leading-snug text-accent">
        <span className="font-semibold">{label}.</span> {children}
      </p>
    </div>
  );
}
