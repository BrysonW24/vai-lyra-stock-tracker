'use client';

import { ChevronDown, ChevronRight, Loader2 } from 'lucide-react';
import { useLinkStatus } from 'next/link';
import { ICON } from '@/components/ScreenKit';

/**
 * The end of a More about row. Opening or shutting a row is a full read on the server, so while the tapped
 * row is waiting it shows a spinner in the chevron's place and says it is opening, instead of looking dead.
 * It sits inside the row's link, which is where useLinkStatus reads from.
 */
export function MoreRowChevron({ open }: { open: boolean }) {
  const { pending } = useLinkStatus();
  if (pending) {
    return (
      <span role="status" aria-label={open ? 'Closing' : 'Opening'} className="shrink-0 text-ink-3">
        <Loader2 aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="animate-spin" />
      </span>
    );
  }
  const Chevron = open ? ChevronDown : ChevronRight;
  return <Chevron aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />;
}
