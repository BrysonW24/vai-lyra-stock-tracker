import { onesToWatch, type WatchReason } from '@/lib/watch-reasons';
import type { SignalRow } from '@/types/scanner';

/** The scan's reasons when Home would list this name under Ones to watch, by Home's own rule; none when it would not. */
export function scanReasons(signal: SignalRow, solo: boolean): WatchReason[] {
  return onesToWatch([signal], [], solo).ones[0]?.reasons ?? [];
}
