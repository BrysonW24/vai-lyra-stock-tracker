'use client';

import { useState } from 'react';
import { Action } from '@/components/ScreenKit';
import { SelectField } from '@/components/ScreenKitForms';
import { HoldingSubmit } from '@/components/portfolio/HoldingSubmit';
import type { Match, PickedColumn, Picks, Unmatched } from '@/lib/portfolio-import/parse';

const FIELDS: { column: PickedColumn; label: string; needed?: true }[] = [
  { column: 'symbol', label: 'Share code', needed: true },
  { column: 'quantity', label: 'Number of shares', needed: true },
  { column: 'price', label: 'Price for one share', needed: true },
  { column: 'date', label: 'Trade date' },
  { column: 'side', label: 'Buy or sell' },
  { column: 'fee', label: 'Brokerage' },
];
const NONE = '';

/** For a file whose column names Lyra does not know: the reader says which column is which. */
export function MatchColumns({ table, picks: before, onMatch, onCancel }: {
  table: Unmatched;
  /** What was picked last time, when the reader comes back to change it. */
  picks?: Picks;
  onMatch: (match: Match) => void;
  onCancel: () => void;
}) {
  const [picks, setPicks] = useState<Picks>(before ?? table.known);
  const columns = table.names.flatMap((name, index) => {
    const example = (table.sample[index] ?? '').slice(0, 24);
    return name.startsWith('Column ') && !example ? [] : [{ value: String(index), label: example ? `${name.slice(0, 40)}: ${example}` : name.slice(0, 40) }];
  });
  const chosen = Object.values(picks);
  const missing = FIELDS.find(({ column, needed }) => needed && picks[column] === undefined);
  const wait = missing
    ? `Choose the column for ${missing.label.toLowerCase()} first.`
    : new Set(chosen).size < chosen.length ? 'Two of these use the same column, so change one of them.' : undefined;

  return (
    <form
      className="grid min-w-0 gap-3"
      aria-label="Match the columns"
      onSubmit={(event) => {
        event.preventDefault();
        if (!wait) onMatch({ file: table.file, sheet: table.sheet, line: table.line, named: table.named, picks });
      }}
    >
      <div>
        <h2 className="text-body font-semibold text-ink">Match the columns</h2>
        <p className="text-sub text-ink-2">Lyra does not know the column names in {table.file}, so say which is which.</p>
        <p className="text-xs leading-relaxed text-ink-3">Each choice shows the first value in that column.</p>
      </div>
      {FIELDS.map(({ column, label, needed }) => (
        <SelectField
          key={column}
          label={label}
          value={picks[column] === undefined ? NONE : String(picks[column])}
          hint={column === 'side' ? 'Leave this out if the file lists what you hold now.' : undefined}
          options={[{ value: NONE, label: needed ? 'Choose a column' : 'Not in this file' }, ...columns]}
          onChange={(value) => setPicks(({ [column]: _old, ...rest }) => (value === NONE ? rest : { ...rest, [column]: Number(value) }))}
        />
      ))}
      <HoldingSubmit busy={false} label="Read the file" wait={wait} />
      <Action quiet wide onClick={onCancel}>Cancel</Action>
    </form>
  );
}
