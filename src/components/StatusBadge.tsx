import type { SignalRow, SignalStatus } from '@/types/scanner';
import { statusClass, statusLabel } from '@/lib/format';
import { RISING_BADGE, risingNote } from '@/lib/prime-setups';

interface StatusBadgeProps {
  status: SignalStatus;
  /** Pass the row so a "No Signal" name the engine also lists as closing in explains itself. */
  signal?: SignalRow;
}

export function StatusBadge({ status, signal }: StatusBadgeProps) {
  const note = signal ? risingNote(signal) : null;
  return (
    <span title={note ?? undefined} className={`inline-flex items-center whitespace-nowrap rounded border px-2 py-1 font-mono text-xs font-semibold ${statusClass(status)}`}>
      {note ? RISING_BADGE : statusLabel(status)}
    </span>
  );
}
