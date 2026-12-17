'use client';

import { Columns3 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

/**
 * A wide table that fits its box.
 *
 * The table sits in a box that reports its own width (a CSS container). Each column says the box
 * width, in rem, from which it has room to show; below that width it is left out rather than pushed
 * off the right edge. Below TABLE_FROM the short list shows instead of the table. The button says how
 * many columns are left out ("Show 9 more columns"), puts every column back and lets the table scroll
 * sideways, for a reader who wants the full grid.
 *
 * The widths are of the box, not the screen, so the same table is right in a full page and in a card.
 * Every column carries a fixed width (w-*), and the columns showing at a given box width must add up
 * to no more than that width: the rendering test adds them up.
 */
export const FIT_BOX = '[container-type:inline-size]';

/** Keep the identifying name and final action visible when a reader opens a wide table. */
export const FIXED_KEY_HEAD = 'sticky left-0 z-20 bg-chrome';
export const FIXED_KEY_CELL = 'sticky left-0 z-10 bg-panel-deep';
export const FIXED_ACTION_HEAD = 'sticky right-0 z-20 bg-chrome';
export const FIXED_ACTION_CELL = 'sticky right-0 z-10 bg-panel-deep';

/**
 * Box width, in rem, from which the table replaces the short list: 40rem (a 600px box, the page font
 * being 15px) is the narrowest the always-on columns of either table fit without scrolling sideways.
 * A 768px tablet, whose box is about 700px, keeps the table it has always had.
 */
export const TABLE_FROM_REM = 40;
export const TABLE_FROM = 'hidden [@container_(min-width:40rem)]:block';
export const LIST_UNTIL = '[@container_(min-width:40rem)]:hidden';

/** Class for a cell that shows once its box is at least this many rem wide. 0 = always. */
const SHOW_FROM = {
  0: '',
  46: 'hidden [@container_(min-width:46rem)]:table-cell',
  52: 'hidden [@container_(min-width:52rem)]:table-cell',
  54: 'hidden [@container_(min-width:54rem)]:table-cell',
  58: 'hidden [@container_(min-width:58rem)]:table-cell',
  60: 'hidden [@container_(min-width:60rem)]:table-cell',
  64: 'hidden [@container_(min-width:64rem)]:table-cell',
  72: 'hidden [@container_(min-width:72rem)]:table-cell',
  76: 'hidden [@container_(min-width:76rem)]:table-cell',
  77: 'hidden [@container_(min-width:77rem)]:table-cell',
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

/**
 * The width of a table's box in rem, as the browser lays it out. Null until it has been measured
 * (the server, the first paint, and a box with no layout).
 */
export function useBoxRem<T extends HTMLElement>(): [RefObject<T | null>, number | null] {
  const ref = useRef<T | null>(null);
  const [rem, setRem] = useState<number | null>(null);
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const read = () => {
      const px = box.getBoundingClientRect().width;
      const root = parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16;
      setRem(px > 0 ? px / root : null);
    };
    read();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', read);
      return () => window.removeEventListener('resize', read);
    }
    const watcher = new ResizeObserver(read);
    watcher.observe(box);
    return () => watcher.disconnect();
  }, []);
  return [ref, rem];
}

/** How many of these columns have no room in a box this wide. Null when the box is not measured. */
export function hiddenColumns(columns: readonly ShowFrom[], boxRem: number | null): number | null {
  return boxRem === null ? null : columns.filter((from) => from > boxRem).length;
}

/**
 * The switch between the columns that fit and every column. It says how many are left out, so
 * nobody takes a missing column for missing data. Hidden where the short list shows, and when every
 * column already fits.
 */
export function AllColumnsButton({ all, onChange, hidden = null, className = '' }: { all: boolean; onChange: (next: boolean) => void; hidden?: number | null; className?: string }) {
  if (!all && hidden === 0) return null;
  const label = all ? 'Show fewer columns' : hidden === null ? 'Show all columns' : `Show ${hidden} more ${hidden === 1 ? 'column' : 'columns'}`;
  return (
    <button
      type="button"
      aria-pressed={all}
      onClick={() => onChange(!all)}
      className={`hidden h-8 shrink-0 items-center [@media(pointer:coarse)]:h-11 gap-2 rounded-cell border px-2 text-xs transition md:flex ${all ? 'border-accent bg-accent-tint/80 text-accent' : 'border-line-strong bg-panel text-ink-2 hover:text-ink'} ${className}`}
    >
      <Columns3 size={14} aria-hidden="true" />
      {label}
    </button>
  );
}
