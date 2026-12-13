'use client';

import { useEffect, useId, useState } from 'react';
import { CapitalContext } from '@/lib/onboarding';
import { Toggle } from '@/components/Toggle';

interface CapitalContextFormProps {
  capital: CapitalContext;
  onChange: (capital: CapitalContext) => void;
  onNext: () => void;
}

/** The most a money box takes. Past this a figure is a slip of the hand, not a balance. */
export const MONEY_CEILING = 1_000_000_000;

const grouped = (n?: number) => (n == null ? '' : n.toLocaleString('en-US', { maximumFractionDigits: 2 }));
const plain = (n?: number) => (n == null ? '' : String(n));

/**
 * What one edit of a money box means. The box keeps exactly what is typed, so nothing changes under
 * the reader's hands: it used to strip everything but digits, which turned 12.345 into 12,345, 1,5
 * into 15 and -100 into 100 without a word (audit V5-022). An edit that cannot be an amount is
 * refused, and the reason is said beside the box.
 */
export function readMoney(typed: string): { ok: true; text: string; value: number | undefined } | { ok: false; why: string } {
  let text = typed.replace(/[\s$£€]/g, '');
  if (text === '') return { ok: true, text: '', value: undefined };
  // A whole grouped figure, as pasted: 12,345 or 1,234,567.50.
  if (/^\d{1,3}(,\d{3})+(\.\d{0,2})?$/.test(text)) text = text.replace(/,/g, '');
  if (text.includes('-')) return { ok: false, why: 'An amount cannot be negative.' };
  if (text.includes(',')) return { ok: false, why: 'Leave out commas: they are added for you. Use a full stop for cents.' };
  if (!/^[\d.]*$/.test(text)) return { ok: false, why: 'Numbers only.' };
  if (!/^\d*\.?\d{0,2}$/.test(text)) return { ok: false, why: 'Amounts go to two decimal places.' };
  const value = text === '.' ? undefined : Number(text);
  if (value !== undefined && value > MONEY_CEILING) return { ok: false, why: `The most this box takes is ${grouped(MONEY_CEILING)}.` };
  return { ok: true, text, value };
}

const CURRENCY_SIGN: Record<string, string> = { GBP: '£', EUR: '€' };

const labelClass = 'text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-3';
const moneyInputClass =
  'h-11 lg:h-8 w-full rounded-cell border border-line-strong bg-panel pl-16 pr-3 font-mono text-[13px] tabular-nums text-ink-title placeholder:text-ink-dim outline-none focus:border-accent/50';

/**
 * Money input. While it has focus it shows what was typed; on leaving it the figure is grouped in
 * thousands. The code and sign in front follow the account currency.
 */
function MoneyInput({ value, onChange, onValidityChange, currency }: { value?: number; onChange: (v?: number) => void; onValidityChange: (invalid: boolean) => void; currency?: string }) {
  const noteId = useId();
  const [focused, setFocused] = useState(false);
  const [text, setText] = useState(plain(value));
  const [why, setWhy] = useState<string | null>(null);

  // A figure set from outside (a saved answer arriving) shows as soon as the box is not being typed in.
  useEffect(() => {
    if (!focused) setText(plain(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <div>
      <div className="relative">
        <span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-[13px] text-ink-dim">
          {currency ?? 'AUD'} {CURRENCY_SIGN[currency ?? ''] ?? '$'}
        </span>
        <input
          type="text"
          inputMode="decimal"
          className={moneyInputClass}
          placeholder="e.g. 5000"
          aria-invalid={why ? true : undefined}
          aria-describedby={why ? noteId : undefined}
          value={why ? text : focused ? text : grouped(value)}
          onFocus={() => {
            if (!why) setText(plain(value));
            setFocused(true);
          }}
          onBlur={() => {
            setFocused(false);
          }}
          onChange={(e) => {
            const read = readMoney(e.target.value);
            setText(e.target.value);
            if (!read.ok) {
              setWhy(read.why);
              onValidityChange(true);
              return;
            }
            setText(read.text);
            setWhy(null);
            onValidityChange(false);
            onChange(read.value);
          }}
        />
      </div>
      {why && (
        <p id={noteId} role="alert" className="mt-1 text-xs leading-snug text-negative">
          {why}
        </p>
      )}
    </div>
  );
}

export function CapitalContextForm({ capital, onChange, onNext }: CapitalContextFormProps) {
  const [invalidFields, setInvalidFields] = useState<Record<string, boolean>>({});
  const onValidityChange = (field: string) => (invalid: boolean) =>
    setInvalidFields((current) => ({ ...current, [field]: invalid }));
  const hasInvalidField = Object.values(invalidFields).some(Boolean);
  const handleChange = <K extends keyof CapitalContext>(key: K, value: CapitalContext[K]) => {
    onChange({ ...capital, [key]: value });
  };

  // Commit the AUD default on mount so an untouched select still persists a base currency (the
  // trade guard reads it). Without this, an unchanged select would leave it undefined -> stuck at USD.
  useEffect(() => {
    if (!capital.baseCurrency) onChange({ ...capital, baseCurrency: 'AUD' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div data-setup-form className="space-y-2.5">
      <p className="text-[11px] leading-snug text-ink-2">Optional - these personalise your portfolio simulations.</p>

      {/* 2-up grid: fills the horizontal space and halves the vertical footprint. */}
      <div className="grid gap-2.5 md:grid-cols-2">
        <label className="grid content-start gap-1">
          <span className={labelClass}>
            Account currency <span className="font-normal lowercase tracking-normal text-ink-dim">· your cash is held in this</span>
          </span>
          <select
            className="h-11 lg:h-8 rounded-cell border border-line-strong bg-panel px-3 text-[13px] text-ink-title outline-none focus:border-accent/50"
            value={capital.baseCurrency || 'AUD'}
            onChange={(e) => handleChange('baseCurrency', e.target.value)}
          >
            <option value="AUD">AUD - Australian dollar</option>
            <option value="USD">USD - US dollar</option>
            <option value="GBP">GBP - British pound</option>
            <option value="EUR">EUR - Euro</option>
            <option value="CAD">CAD - Canadian dollar</option>
            <option value="NZD">NZD - New Zealand dollar</option>
          </select>
        </label>

        <label className="grid content-start gap-1">
          <span className={labelClass}>Cash available</span>
          <MoneyInput value={capital.cashAvailable} onChange={(v) => handleChange('cashAvailable', v)} onValidityChange={onValidityChange('cashAvailable')} currency={capital.baseCurrency} />
        </label>

        <label className="grid content-start gap-1">
          <span className={labelClass}>Monthly contribution</span>
          <MoneyInput value={capital.monthlyContribution} onChange={(v) => handleChange('monthlyContribution', v)} onValidityChange={onValidityChange('monthlyContribution')} currency={capital.baseCurrency} />
        </label>

        <div className="grid content-start gap-1">
          <span className={labelClass}>
            Max position size <span className="font-normal lowercase tracking-normal text-ink-dim">· most per stock</span>
          </span>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {[5, 10, 15, 20].map((pct) => (
              <button
                key={pct}
                onClick={() => handleChange('maxPositionSizePct', pct)}
                type="button"
                className={`h-11 lg:h-8 rounded-cell text-[13px] font-semibold transition ${
                  capital.maxPositionSizePct === pct
                    ? 'border border-accent bg-accent-tint/80 text-accent'
                    : 'border border-line-strong bg-panel text-ink-3 hover:border-line-hair'
                }`}
              >
                {pct}%
              </button>
            ))}
          </div>
        </div>

        <label className="grid content-start gap-1">
          <span className={labelClass}>Primary outcome</span>
          <select
            className="h-11 lg:h-8 rounded-cell border border-line-strong bg-panel px-3 text-[13px] text-ink-title outline-none focus:border-accent/50"
            value={capital.primaryOutcome || ''}
            onChange={(e) => handleChange('primaryOutcome', e.target.value || undefined)}
          >
            <option value="">Select an outcome...</option>
            <option value="portfolio_growth">Portfolio growth</option>
            <option value="income_from_trading">Income from trading</option>
            <option value="dividend_income">Dividend income</option>
            <option value="capital_preservation">Capital preservation</option>
            <option value="learning_discipline">Learning &amp; discipline</option>
            <option value="high_growth_tech">High-growth tech exposure</option>
          </select>
        </label>
      </div>

      <div className="overflow-hidden rounded-cell border border-line-strong bg-panel">
        <div className="flex items-center justify-between gap-3 px-3 py-2">
          <div className="min-w-0">
            <p className="text-[13px] font-medium text-ink">Enable portfolio simulations</p>
            <p data-sim-note className="text-xs leading-snug text-ink-3">Run what-if scenarios with trade amounts.</p>
          </div>
          <Toggle
            checked={Boolean(capital.simulationEnabled)}
            onChange={(v) => handleChange('simulationEnabled', v)}
            label="Enable portfolio simulations"
          />
        </div>

        {capital.simulationEnabled && (
          <label className="grid gap-1 border-t border-line px-3 py-2">
            <span className={labelClass}>Default trade amount</span>
            <MoneyInput value={capital.defaultTradeAmount} onChange={(v) => handleChange('defaultTradeAmount', v)} onValidityChange={onValidityChange('defaultTradeAmount')} currency={capital.baseCurrency} />
          </label>
        )}
      </div>

      <button
        data-setup-primary
        type="button"
        onClick={onNext}
        disabled={hasInvalidField}
        className="min-h-[44px] w-full rounded-cell bg-[image:var(--lyra-cta-gradient)] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_10px_24px_-10px_rgba(67,209,139,0.55)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
      >
        Continue
      </button>
    </div>
  );
}
