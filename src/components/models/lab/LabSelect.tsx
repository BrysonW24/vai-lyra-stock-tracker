'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, Check } from 'lucide-react';

/**
 * LabSelect - a compact, accessible dropdown. One clean control that shows the current choice and
 * opens a tidy list on tap, so a complex configuration reads as a few simple selectors instead of a
 * wall of buttons. Closes on outside click or Escape. Options can carry an availability badge and a
 * one-line subtitle; a disabled option stays visible (all features on) but cannot be chosen.
 */

export type BadgeTone = 'live' | 'not-on' | 'reference' | 'planned';

const BADGE_TONE: Record<BadgeTone, string> = {
  live: 'bg-positive-tint text-positive ring-1 ring-positive/30',
  'not-on': 'bg-blue-tint text-blue-info ring-1 ring-blue-info/30',
  reference: 'bg-accent-tint text-accent ring-1 ring-accent/40',
  planned: 'bg-ink/10 text-ink-2',
};

export interface LabOption {
  value: string;
  label: string;
  sub?: string;
  badge?: { text: string; tone?: BadgeTone };
  disabled?: boolean;
}

function Badge({ text, tone }: { text: string; tone?: BadgeTone }) {
  return (
    <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${BADGE_TONE[tone ?? 'planned']}`}>{text}</span>
  );
}

export function LabSelect({
  value,
  options,
  onChange,
  ariaLabel,
  compact = false,
}: {
  value: string;
  options: LabOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
  /** Tighter trigger for inline controls (e.g. a sort selector inside a panel header). */
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const selected = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((v) => !v)}
        className={`flex min-h-11 w-full items-center gap-2 rounded-xl border border-ink/12 bg-ink/[0.04] text-left transition hover:border-ink/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400 ${
          compact ? 'px-2.5 py-1.5' : 'px-3 py-2.5'
        }`}
      >
        <span className={`min-w-0 flex-1 break-words font-medium text-ink-title ${compact ? 'text-[12px]' : 'text-[14px]'}`}>
          {selected?.label}
        </span>
        {selected?.badge ? <Badge text={selected.badge.text} tone={selected.badge.tone} /> : null}
        <ChevronDown size={compact ? 14 : 16} className={`shrink-0 text-ink-3 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open ? (
        <div className="absolute z-40 mt-1.5 w-full overflow-hidden rounded-xl border border-ink/12 bg-panel shadow-2xl shadow-black/50">
          <LabOptionList
            value={value}
            options={options}
            ariaLabel={ariaLabel}
            className="max-h-72 overflow-y-auto py-1"
            onChange={(v) => {
              onChange(v);
              setOpen(false);
            }}
          />
        </div>
      ) : null}
    </div>
  );
}

/**
 * The choices themselves, as a list: the dropdown above opens it, and the Model Lab's sheets show it
 * whole. A disabled choice stays visible and focusable, says why it cannot be chosen, and does nothing.
 */
export function LabOptionList({
  value,
  options,
  onChange,
  ariaLabel,
  className = '',
}: {
  value: string;
  options: LabOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
  className?: string;
}) {
  const reasonPrefix = useId();
  return (
    <ul role="listbox" aria-label={ariaLabel} className={className}>
      {options.map((o, place) => {
        const active = o.value === value;
        const reasonId = `${reasonPrefix}-${place}-reason`;
        return (
          <li key={o.value}>
            <button
              type="button"
              role="option"
              aria-selected={active}
              aria-disabled={Boolean(o.disabled)}
              aria-describedby={o.disabled ? reasonId : undefined}
              onClick={() => {
                if (o.disabled) return;
                onChange(o.value);
              }}
              className={`flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left transition ${
                o.disabled ? 'cursor-not-allowed opacity-45' : active ? 'bg-blue-info/[0.12]' : 'hover:bg-ink/[0.06]'
              }`}
            >
              <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                {active ? <Check size={14} className="text-blue-info" /> : null}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block break-words text-sub text-ink-title">{o.label}</span>
                {o.sub || o.disabled ? (
                  <span id={o.disabled ? reasonId : undefined} className="block break-words text-xs text-ink-3">
                    {o.sub ?? 'Not available yet.'}
                  </span>
                ) : null}
              </span>
              {o.badge ? <Badge text={o.badge.text} tone={o.badge.tone} /> : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
