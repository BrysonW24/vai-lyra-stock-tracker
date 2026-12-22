'use client';

import { useState } from 'react';
import { Action } from '@/components/ScreenKit';
import { compactFieldClass, fieldLabelClass, TextField } from '@/components/ScreenKitForms';
import { holdingProblems, type HoldingFields } from '@/components/forms/checks';
import { localDayIso } from '@/lib/local-day';
import { normaliseSymbol } from '@/lib/symbols';
import { deviceTimezone } from '@/lib/timezone';
import type { ImportRow } from '@/lib/portfolio-import/parse';

type Typed = Omit<HoldingFields, 'symbol'>;

/** Change what was read for one share, before anything is saved. */
export function CorrectLots({ symbol, lots, onDone, onCancel }: {
  symbol: string;
  lots: ImportRow[];
  onDone: (lots: ImportRow[]) => void;
  onCancel: () => void;
}) {
  const [code, setCode] = useState(symbol);
  const [typed, setTyped] = useState<Typed[]>(() => lots.map((lot) => ({
    quantity: String(lot.quantity),
    averageBuyPrice: String(lot.averageBuyPrice),
    brokerageFee: String(lot.brokerageFee),
    purchaseDate: lot.purchaseDate ?? '',
  })));
  // Nothing is marked wrong before the first try, as in the add-holding form.
  const [tried, setTried] = useState(false);
  const today = localDayIso(new Date(), deviceTimezone());
  const problems = typed.map((lot) => holdingProblems({ ...lot, symbol: code }, today));
  const shown = tried ? problems : typed.map((): (typeof problems)[number] => ({}));
  const set = (index: number, change: Partial<Typed>) =>
    setTyped((current) => current.map((lot, i) => (i === index ? { ...lot, ...change } : lot)));

  const use = () => {
    setTried(true);
    if (problems.some((found) => Object.keys(found).length)) return;
    onDone(typed.map((lot) => ({
      symbol: normaliseSymbol(code),
      quantity: Number(lot.quantity),
      averageBuyPrice: Number(lot.averageBuyPrice),
      brokerageFee: Number(lot.brokerageFee || 0),
      ...(lot.purchaseDate ? { purchaseDate: lot.purchaseDate } : {}),
    })));
  };

  return (
    <div role="group" aria-label={`Correct ${symbol}`} className="mb-3 grid min-w-0 gap-3 rounded-control bg-well p-3">
      <TextField
        compact label="Share code" value={code} onChange={setCode} error={shown[0]?.symbol}
        hint="ASX codes end in .AX, like BHP.AX" input={{ autoCapitalize: 'characters', autoComplete: 'off' }}
      />
      {typed.map((lot, index) => (
        <fieldset key={index} className="grid min-w-0 gap-3">
          {typed.length > 1 && <legend className="pb-1 text-sub font-semibold text-ink">Purchase {index + 1}</legend>}
          <TextField compact label="Number of shares" inputMode="decimal" value={lot.quantity} error={shown[index].quantity} onChange={(quantity) => set(index, { quantity })} />
          <TextField compact label="Price for one share" inputMode="decimal" value={lot.averageBuyPrice} error={shown[index].averageBuyPrice} onChange={(averageBuyPrice) => set(index, { averageBuyPrice })} />
          <TextField compact label="Brokerage" inputMode="decimal" value={lot.brokerageFee} error={shown[index].brokerageFee} onChange={(brokerageFee) => set(index, { brokerageFee })} />
          <label className="grid min-w-0">
            <span className={fieldLabelClass}>Purchase date</span>
            <input type="date" max={today} className={compactFieldClass} value={lot.purchaseDate} onChange={(event) => set(index, { purchaseDate: event.target.value })} />
            {shown[index].purchaseDate && <span role="alert" className="text-sub text-negative-soft">{shown[index].purchaseDate}</span>}
          </label>
        </fieldset>
      ))}
      <Action wide onClick={use}>Use these</Action>
      <Action quiet wide onClick={onCancel}>Leave as it was</Action>
    </div>
  );
}
