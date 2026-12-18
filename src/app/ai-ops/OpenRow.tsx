'use client';

import { ChevronRight } from 'lucide-react';
import { ICON } from '@/components/ScreenKit';

/**
 * A row that opens a page at the same address or a sheet: its name, one muted line, an optional value
 * and the arrow. 52px, as the kit's menu rows (PlainRow with a chevron, as a button).
 */
export function OpenRow({ name, second, value, onOpen, dialog = false }: { name: string; second?: string; value?: string; onOpen: () => void; dialog?: boolean }) {
  return (
    <li className="border-b border-line last:border-b-0">
      <button
        type="button"
        onClick={onOpen}
        aria-haspopup={dialog ? 'dialog' : undefined}
        className="flex min-h-[52px] w-full items-center gap-3 py-1.5 text-left transition hover:bg-panel"
      >
        <span className="flex min-w-0 flex-1 flex-col justify-center">
          <span className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 break-words text-[16px] font-semibold leading-6 text-ink">{name}</span>
            {/* Spaces between the parts, so a screen reader says "chat 288 · 91% openrouter:free" and not one run-on word. */}
            {value ? ' ' : null}
            {value ? <span className="shrink-0 font-mono text-sm tabular-nums text-ink">{value}</span> : null}
          </span>
          {second ? ' ' : null}
          {second ? <span className="mt-0.5 block break-words text-xs text-ink-3">{second}</span> : null}
        </span>
        <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />
      </button>
    </li>
  );
}
