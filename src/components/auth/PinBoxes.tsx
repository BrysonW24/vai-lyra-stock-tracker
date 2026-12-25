'use client';

import { useId, useState } from 'react';

const SIX = [0, 1, 2, 3, 4, 5];

/**
 * A 6-digit PIN as auth-forgot-pin-b-v3.html draws it (frame 4): six boxes 52 high. It is ONE real input lying under
 * the six, so a paste, the keyboard's own fill and a password manager all land in it whole, and a screen reader
 * hears one named field. The boxes are a drawing of its value. Only digits are kept, six at most.
 */
export function PinBoxes({
  label,
  name,
  value,
  onChange,
  show = false,
  hint,
  error,
}: {
  label: string;
  name: string;
  value: string;
  onChange: (digits: string) => void;
  /** Draw the digits, not dots. */
  show?: boolean;
  hint?: string;
  error?: string;
}) {
  const id = useId();
  const [focused, setFocused] = useState(false);
  const below = error ?? hint;
  // The box the next digit goes in: the last one once all six are typed.
  const at = Math.min(value.length, 5);
  return (
    <div className="grid gap-[6px]">
      <label htmlFor={id} className="text-sub font-medium text-ink-2">
        {label}
      </label>
      <div className="relative">
        {/* The real field, the size of all six. The boxes are drawn over it and let presses through, so a press
            anywhere types here, and a colour a browser gives a filled field stays behind them. No maxLength: a paste
            with spaces in it must arrive whole, and only six digits are kept below. */}
        <input
          id={id}
          name={name}
          type={show ? 'text' : 'password'}
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="new-password"
          value={value}
          onChange={(event) => onChange(event.target.value.replace(/\D/g, '').slice(0, 6))}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          aria-invalid={error ? true : undefined}
          aria-describedby={below ? `${id}-below` : undefined}
          className="absolute inset-0 h-full w-full cursor-text rounded-control border-0 bg-transparent p-0 text-transparent caret-transparent outline-none"
        />
        <div aria-hidden data-pin-boxes className="pointer-events-none relative grid grid-cols-6 gap-[8px]">
          {SIX.map((box) => (
            <span
              key={box}
              data-pin-box={value[box] ? 'filled' : 'empty'}
              className={`grid h-[52px] min-w-0 place-items-center rounded-control border bg-panel text-title font-bold text-ink ${
                error ? 'border-negative' : focused && box === at ? 'border-blue ring-2 ring-blue-tint' : 'border-line-strong'
              }`}
            >
              {value[box] ? (show ? value[box] : '\u2022') : ''}
            </span>
          ))}
        </div>
      </div>
      {below ? (
        <p id={`${id}-below`} role={error ? 'alert' : undefined} className={`text-sub ${error ? 'text-negative-soft' : 'text-ink-3'}`}>
          {below}
        </p>
      ) : null}
    </div>
  );
}
