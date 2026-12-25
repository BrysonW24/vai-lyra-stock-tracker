'use client';

import { useState } from 'react';
import { Check } from 'lucide-react';
import { Action, ICON } from '@/components/ScreenKit';
import { Chips, Sheet } from '@/components/ScreenKitForms';
import { sortedTableRows, type TableSort } from '@/components/tables/heading';
import type { TickerSetting } from '@/types/scanner';

type SortKey = 'symbol' | 'companyName' | 'sector' | 'industry' | 'exchange';
type Direction = 'ascending' | 'descending';
const SORTS: { value: 'default' | SortKey; label: string }[] = [
  { value: 'default', label: 'Default order' },
  { value: 'symbol', label: 'Ticker' },
  { value: 'companyName', label: 'Company' },
  { value: 'sector', label: 'Sector' },
  { value: 'industry', label: 'Industry' },
  { value: 'exchange', label: 'Exchange' },
];
const DIRECTIONS: { value: Direction; label: string }[] = [
  { value: 'ascending', label: 'A to Z' },
  { value: 'descending', label: 'Z to A' },
];

/** A sector, industry or exchange as it can be shown, or null: never the word Unknown. */
export const known = (value?: string | null) => (value && value.trim() && value.trim().toLowerCase() !== 'unknown' ? value.trim() : null);

/** The scan list's one sort, on Solo and with an account: the button that says the whole choice, and its sheet. */
export function useScanSort(rows: TickerSetting[]) {
  const [sortId, setSortId] = useState<'default' | SortKey>('default');
  const [direction, setDirection] = useState<Direction>('ascending');
  const [open, setOpen] = useState(false);
  // The sector is worth a place on a row, and in the sort menu, only once the list spans more than one.
  const manySectors = new Set(rows.map((ticker) => known(ticker.sector)).filter(Boolean)).size > 1;
  const options = SORTS.filter((item) => manySectors || item.value !== 'sector');
  const chosen = options.find((item) => item.value === sortId && item.value !== 'default');
  const sort: TableSort<SortKey> = chosen && chosen.value !== 'default' ? { key: chosen.value, direction } : null;
  // The button says the whole choice, so A to Z and Z to A read differently: "company, Z to A".
  const word = chosen ? `${chosen.label.toLowerCase()}, ${direction === 'ascending' ? 'A to Z' : 'Z to A'}` : 'default';
  return {
    manySectors,
    sorted: (list: TickerSetting[]) => sortedTableRows(list, sort, (ticker, key) => known(ticker[key])),
    button: <Action quiet onClick={() => setOpen(true)}>{`Sort: ${word}`}</Action>,
    sheet: (
      <Sheet open={open} title="Sort" onClose={() => setOpen(false)}>
        <Chips label="Direction" value={direction} onChange={setDirection} options={DIRECTIONS} />
        <ul>
          {options.map((item) => (
            <li key={item.value} className="border-b border-line last:border-b-0">
              <button
                type="button"
                aria-pressed={item.value === sortId}
                onClick={() => { setSortId(item.value); setOpen(false); }}
                className={`flex min-h-11 w-full items-center justify-between gap-3 py-2 text-left text-body ${item.value === sortId ? 'font-semibold text-blue-info' : 'text-ink'}`}
              >
                {item.label}
                {item.value === sortId ? <Check aria-hidden size={ICON.body} strokeWidth={ICON.stroke} className="shrink-0 text-blue-info" /> : null}
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
    ),
  };
}
