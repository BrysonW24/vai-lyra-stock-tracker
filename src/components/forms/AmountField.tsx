'use client';

import { useEffect, useState } from 'react';
import { fieldErrorProps } from '@/components/forms/FieldError';
import { compactFieldClass, fieldLabelClass } from '@/components/ScreenKitForms';
import { refusedPaste } from '@/lib/pasted-number';

export interface AmountRange {
  /** The smallest figure that makes sense. */
  min: number;
  /** The largest figure the box takes. */
  max: number;
  /** How the range is said when a figure is outside it: "between $100 and $100,000,000". */
  unit?: '$' | '%' | '';
  /** A price: anything above 0, said as a price. */
  price?: boolean;
  /** Counts such as months cannot have a fractional part. */
  integer?: boolean;
}

const show = (value: number, unit: AmountRange['unit']) => {
  const text = value.toLocaleString('en-US', { maximumFractionDigits: 2 });
  return unit === '$' ? `$${text}` : unit === '%' ? `${text}%` : text;
};

/** What is wrong with a typed figure, as the sentence shown for its box, or null. */
export function amountProblem(value: number, { min, max, unit, price, integer }: AmountRange): string | null {
  if (price) {
    if (!Number.isFinite(value) || value <= 0) return 'Enter a price above 0.';
    if (value > max) return `That price is too large. Enter a price under ${show(max, '')}.`;
    return null;
  }
  if (!Number.isFinite(value) || value < min || value > max) return `Enter a figure between ${show(min, unit)} and ${show(max, unit)}.`;
  if (integer && !Number.isInteger(value)) return 'Enter a whole number.';
  return null;
}

interface AmountFieldProps {
  id: string;
  label: string;
  /** NaN while the box is empty. */
  value: number;
  onChange: (value: number) => void;
  integer?: boolean;
  error?: string | null;
}

/**
 * One figure to type, as practice-calculators.html draws it: the label over a 44px box. What is wrong with
 * it is a line of its own: in a two-column form it runs the full width under every box, not in a half column.
 */
export function AmountField({ id, label, value, onChange, integer = false, error }: AmountFieldProps) {
  const [text, setText] = useState(Number.isFinite(value) ? String(value) : '');

  // A reset from outside moved the figure: the box follows. Typing is left alone.
  useEffect(() => {
    setText((current) => {
      const typed = current.trim() === '' ? NaN : Number(current);
      if (Object.is(typed, value) || (Number.isNaN(typed) && Number.isNaN(value))) return current;
      return Number.isFinite(value) ? String(value) : '';
    });
  }, [value]);

  const [pasteNote, setPasteNote] = useState<string | null>(null);
  const shownError = pasteNote ?? error;
  const errorId = `${id}-error`;

  return (
    <>
      <div className="min-w-0">
        <label htmlFor={id} className={fieldLabelClass}>
          {label}
        </label>
        <input
          id={id}
          type="number"
          inputMode={integer ? 'numeric' : 'decimal'}
          step={integer ? 1 : 'any'}
          value={text}
          onPaste={(event) => setPasteNote(refusedPaste(event))}
          onChange={(event) => {
            setPasteNote(null);
            setText(event.target.value);
            onChange(event.target.value.trim() === '' ? NaN : Number(event.target.value));
          }}
          className={`${compactFieldClass} tabular-nums aria-[invalid=true]:border-negative aria-[invalid=true]:focus:border-negative`}
          {...fieldErrorProps(errorId, shownError)}
        />
      </div>
      {shownError ? (
        <p id={errorId} role="alert" className="order-last col-span-full text-sub font-medium leading-snug text-negative">
          {shownError}
        </p>
      ) : null}
    </>
  );
}
