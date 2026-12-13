'use client';

import { useEffect, useState } from 'react';
import { FIELD_INVALID_CLASS, FieldError, fieldErrorProps } from '@/components/forms/FieldError';
import { refusedPaste } from '@/lib/pasted-number';

export interface AmountRange {
  /** The smallest figure that makes sense. */
  min: number;
  /** Where the slider ends. */
  max: number;
  /** The largest figure the box takes, when that is more than the slider reaches. */
  most?: number;
  step: number;
  /** '$' goes before the box, '%' after it. */
  unit?: '$' | '%' | '';
  /** False for a price: a box only, no slider. */
  slider?: boolean;
  /** Counts such as months cannot have a fractional part. */
  integer?: boolean;
}

const show = (value: number, unit: AmountRange['unit']) => {
  const text = value.toLocaleString('en-US', { maximumFractionDigits: 2 });
  return unit === '$' ? `$${text}` : unit === '%' ? `${text}%` : text;
};

/** What is wrong with a typed figure, as the sentence shown under its box, or null. */
export function amountProblem(value: number, range: AmountRange): string | null {
  const { min, unit } = range;
  const max = range.most ?? range.max;
  if (range.slider === false) {
    if (!Number.isFinite(value) || value <= 0) return 'Enter a price above 0.';
    if (value > max) return `That price is too large. Enter a price under ${show(max, '')}.`;
    return null;
  }
  if (!Number.isFinite(value) || value < min || value > max) return `Enter a figure between ${show(min, unit)} and ${show(max, unit)}.`;
  if (range.integer && !Number.isInteger(value)) return 'Enter a whole number.';
  return null;
}

interface AmountFieldProps extends AmountRange {
  id: string;
  label: string;
  /** NaN while the box is empty. */
  value: number;
  onChange: (value: number) => void;
  error?: string | null;
}

/**
 * One figure, two ways to set it: a box to type the exact number, and a slider for a quick move.
 * The slider's scale starts on a multiple of its step, so every stop is a round number, and it
 * never goes under the smallest figure that makes sense. The label is tied to the box; the slider
 * has its own name for a screen reader.
 */
export function AmountField({ id, label, value, onChange, min, max, step, unit = '', slider = true, integer = false, error }: AmountFieldProps) {
  const [text, setText] = useState(Number.isFinite(value) ? String(value) : '');

  // The slider (or a reset from outside) moved the figure: the box follows. Typing is left alone.
  useEffect(() => {
    setText((current) => {
      const typed = current.trim() === '' ? NaN : Number(current);
      if (Object.is(typed, value) || (Number.isNaN(typed) && Number.isNaN(value))) return current;
      return Number.isFinite(value) ? String(value) : '';
    });
  }, [value]);

  const [pasteNote, setPasteNote] = useState<string | null>(null);
  const shownError = pasteNote ?? error;

  const scaleStart = Math.round(Math.floor(min / step + 1e-9) * step * 1e6) / 1e6;
  const onScale = Number.isFinite(value) ? Math.min(max, Math.max(scaleStart, value)) : scaleStart;
  const errorId = `${id}-error`;

  return (
    <div>
      <label htmlFor={id} className="block text-xs font-semibold uppercase tracking-[0.14em] text-ink-3">
        {label}
      </label>
      <div className="mt-1 flex items-center gap-1.5 font-mono text-sm text-ink-2">
        {unit === '$' && <span aria-hidden>$</span>}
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
          className={`min-h-11 w-full max-w-[12rem] rounded-cell border border-line-strong bg-panel px-2 py-1 font-mono text-sm text-ink focus:border-blue-focus focus:outline-none ${shownError ? FIELD_INVALID_CLASS : ''}`}
          {...fieldErrorProps(errorId, shownError)}
        />
        {unit === '%' && <span aria-hidden>%</span>}
      </div>
      {slider && (
        <input
          type="range"
          aria-label={`${label} slider`}
          min={scaleStart}
          max={max}
          step={step}
          value={onScale}
          onChange={(event) => onChange(Math.max(min, Number(event.target.value)))}
          className="mt-1 h-11 w-full"
        />
      )}
      <FieldError id={errorId} message={shownError} />
    </div>
  );
}
