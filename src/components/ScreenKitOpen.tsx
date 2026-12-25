'use client';

/**
 * The part of a kit row that opens in place: a button laid over the whole row, and the area it opens
 * under the row. Kept apart from ScreenKit.tsx, which also renders on the server, because it keeps
 * state. Anything in the row that is itself a link or a button sits above the button (`relative z-10`).
 */
import { useId, useState, type ReactNode } from 'react';

/** The button over a whole row: it shows nothing itself, and a screen reader hears `label`. */
export function RowButton({ label, onClick, expanded, controls, current = false }: {
  label: string;
  onClick: () => void;
  /** Only for a row that opens in place: whether it is open, and the id of what it opens. */
  expanded?: boolean;
  controls?: string;
  /** What the row opens is showing beside the list. */
  current?: boolean;
}) {
  return (
    <button
      type="button"
      aria-current={current || undefined}
      aria-expanded={expanded}
      aria-controls={controls}
      onClick={onClick}
      className="absolute inset-0 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-focus"
    >
      <span className="sr-only">{label}</span>
    </button>
  );
}

export function RowOpener({
  label,
  children,
  defaultOpen = false,
  className = '',
}: {
  /** Names the row's button for a screen reader, such as "MSFT details". The row shows no word for it. */
  label: string;
  /** What opens under the row. */
  children: ReactNode;
  defaultOpen?: boolean;
  /** Places the opened area in the row's grid. */
  className?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <>
      <RowButton label={label} expanded={open} controls={id} onClick={() => setOpen((was) => !was)} />
      {/* As the renders' .open: 10px under the row, 12px in, the ground colour, 14px words, 6px apart. */}
      <div id={id} hidden={!open} className={`relative z-10 mt-[10px] ${open ? 'grid' : 'hidden'} gap-[6px] rounded-control bg-ground p-[12px] text-sub text-ink ${className}`}>
        {children}
      </div>
    </>
  );
}
