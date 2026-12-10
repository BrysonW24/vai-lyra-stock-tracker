'use client';

import { Columns3 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

/**
 * A wide table that fits its box.
 *
 * The table sits in a box that reports its own width (a CSS container). Each column says the box
 * width, in rem, from which it has room to show; below that width it is left out rather than pushed
 * off the right edge. Below TABLE_FROM the short list shows instead of the table. "Show all columns"
 * puts every column back and lets the table scroll sideways, for a reader who wants the full grid.
 *
 * The widths are of the box, not the screen, so the same table is right in a full page and in a card.
 * Every column carries a fixed width (w-*), and the columns showing at a given box width must add up
 * to no more than that width: the rendering test adds them up.
 */
export const FIT_BOX = '[container-type:inline-size]';

/** Box width, in rem, from which the table replaces the short list. */
export const TABLE_FROM_REM = 46;
export const TABLE_FROM = 'hidden [@container_(min-width:46rem)]:block';
export const LIST_UNTIL = '[@container_(min-width:46rem)]:hidden';

/** Class for a cell that shows once its box is at least this many rem wide. 0 = always. */
const SHOW_FROM = {
  0: '',
  52: 'hidden [@container_(min-width:52rem)]:table-cell',
  58: 'hidden [@container_(min-width:58rem)]:table-cell',
  60: 'hidden [@container_(min-width:60rem)]:table-cell',
  64: 'hidden [@container_(min-width:64rem)]:table-cell',
  76: 'hidden [@container_(min-width:76rem)]:table-cell',
  84: 'hidden [@container_(min-width:84rem)]:table-cell',
  90: 'hidden [@container_(min-width:90rem)]:table-cell',
  96: 'hidden [@container_(min-width:96rem)]:table-cell',
  110: 'hidden [@container_(min-width:110rem)]:table-cell',
  136: 'hidden [@container_(min-width:136rem)]:table-cell',
} as const;

export type ShowFrom = keyof typeof SHOW_FROM;

/** The show/hide class for one column: nothing is hidden once the reader asks for all columns. */
export function showFrom(from: ShowFrom, allColumns: boolean): string {
  return allColumns ? '' : SHOW_FROM[from];
}

/**
 * Whether the reader asked for every column, remembered on this device per table.
 * Starts as "no" on the server and the first paint, then reads the saved choice.
 */
export function useAllColumns(table: string): [boolean, (next: boolean) => void] {
  const key = `lyra.table.${table}.allColumns`;
  const [all, setAll] = useState(false);
  useEffect(() => {
    try {
      setAll(window.localStorage.getItem(key) === '1');
    } catch {
      // Storage can be blocked; the choice then lasts for this visit only.
    }
  }, [key]);
  const choose = useCallback(
    (next: boolean) => {
      setAll(next);
      try {
        if (next) window.localStorage.setItem(key, '1');
        else window.localStorage.removeItem(key);
      } catch {
        // Not remembered, still applied.
      }
    },
    [key],
  );
  return [all, choose];
}

/** The switch between the columns that fit and every column. Hidden where the short list shows. */
export function AllColumnsButton({ all, onChange, className = '' }: { all: boolean; onChange: (next: boolean) => void; className?: string }) {
  return (
    <button
      type="button"
      aria-pressed={all}
      onClick={() => onChange(!all)}
      className={`hidden h-8 shrink-0 items-center gap-2 rounded-cell border px-2 text-[11px] transition md:flex ${all ? 'border-accent bg-accent-tint/80 text-accent' : 'border-line-strong bg-panel text-ink-2 hover:text-ink'} ${className}`}
    >
      <Columns3 size={14} aria-hidden="true" />
      {all ? 'Show fewer columns' : 'Show all columns'}
    </button>
  );
}
