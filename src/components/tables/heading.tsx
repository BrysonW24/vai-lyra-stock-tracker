'use client';

import { ArrowDown, ArrowDownUp, ArrowUp } from 'lucide-react';
import { useState } from 'react';

export type SortDirection = 'ascending' | 'descending';
export type TableSort<K extends string> = { key: K; direction: SortDirection } | null;
type SortValue = number | string | null | undefined;

/** A shared keyboard-operable header; descriptions work without a hover tooltip. */
export function TableHeading<K extends string>({
  label, help, className = '', sortKey, sort, onSort,
}: {
  label: string;
  help: string;
  className?: string;
  sortKey?: K;
  sort?: TableSort<K>;
  onSort?: (key: K) => void;
}) {
  const active = sortKey && sort?.key === sortKey ? sort.direction : 'none';
  const sortable = sortKey !== undefined && onSort !== undefined;
  return (
    <th scope="col" className={className} title={help} aria-description={help} aria-sort={sortable ? active : undefined}>
      {sortable ? (
        <button
          type="button"
          onClick={() => sortKey !== undefined && onSort?.(sortKey)}
          aria-label={`Sort by ${label}${active === 'none' ? '' : `, currently ${active}`}`}
          title={help}
          className="inline-flex min-h-8 max-md:min-h-11 max-md:min-w-11 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11 items-center gap-1 text-left text-xs font-semibold text-inherit hover:text-accent focus-visible:rounded-cell focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {label}
          {active === 'ascending' ? <ArrowUp size={12} aria-hidden="true" /> : active === 'descending' ? <ArrowDown size={12} aria-hidden="true" /> : <ArrowDownUp size={12} aria-hidden="true" />}
        </button>
      ) : label}
    </th>
  );
}

/** Sort displayed values, never their formatted currency/percent strings. Unknowns stay last. */
export function sortedTableRows<T, K extends string>(
  rows: readonly T[],
  sort: TableSort<K>,
  value: (row: T, key: K) => SortValue,
): T[] {
  if (!sort) return [...rows];
  const usable = (item: SortValue) => typeof item === 'number' && !Number.isFinite(item) ? null : item ?? null;
  return rows.map((row, index) => ({ row, index })).sort((a, b) => {
    const left = usable(value(a.row, sort.key));
    const right = usable(value(b.row, sort.key));
    if (left === null || right === null) return left === right ? a.index - b.index : left === null ? 1 : -1;
    const order = typeof left === 'number' && typeof right === 'number'
      ? left - right
      : String(left).localeCompare(String(right), undefined, { numeric: true });
    return (sort.direction === 'ascending' ? order : -order) || a.index - b.index;
  }).map(({ row }) => row);
}

export function useTableSort<K extends string>(initial: TableSort<K> = null) {
  const [sort, setSort] = useState<TableSort<K>>(initial);
  const toggle = (key: K) => setSort((current) => ({
    key,
    direction: current?.key === key && current.direction === 'ascending' ? 'descending' : 'ascending',
  }));
  return { sort, toggle, clear: () => setSort(null) };
}
