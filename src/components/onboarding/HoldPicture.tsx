import { HelpCircle } from 'lucide-react';
import { IconTile } from '@/components/ScreenKit';
import type { HoldTime } from '@/lib/hold-time';

/** One small line for each answer, as around-the-core-2026-12-25.html (number 3) draws them: a shape, not a real share. */
const LINES: Partial<Record<HoldTime, string>> = {
  years: 'M0 80 L20 70 L40 62 L60 48 L80 36 L100 22',
  months: 'M0 60 L15 70 L30 52 L45 62 L60 40 L80 46 L100 28',
  days: 'M0 50 L8 30 L16 62 L24 38 L32 70 L42 34 L52 58 L62 30 L72 64 L84 40 L100 52',
};

/** The picture beside an answer to "How long do you hold?". The words beside it say the same, so it is hidden from a screen reader. */
export function HoldPicture({ hold }: { hold: HoldTime }) {
  const line = LINES[hold];
  if (!line) return <IconTile row icon={HelpCircle} />;
  return (
    <svg data-hold={hold} aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="h-[36px] w-[72px] shrink-0 overflow-visible text-ink-3">
      <path d={line} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
