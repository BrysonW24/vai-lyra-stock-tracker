'use client';

import { useRef, useState } from 'react';
import { Action } from '@/components/ScreenKit';
import { Segmented, fieldLabelClass } from '@/components/ScreenKitForms';
import { formatCurrency } from '@/lib/format';
import { currencyForSymbol } from '@/lib/symbols';
import { isTypedPair } from '@/lib/trading/trade-intent';
import { addLocalTradeLog } from '@/lib/local-trades';

type FieldName = 'symbol' | 'shares' | 'price';
type Errors = Partial<Record<FieldName | 'form', string>>;

/** Digits with at most one point. `Number` alone also reads "1e3" and "0x10", which nobody means as a trade. */
const PLAIN_NUMBER = /^\s*(\d+(\.\d*)?|\.\d+)\s*$/;

/**
 * A plain "Log a trade" form for Solo, where there is no account and chat was the only way in.
 * It writes the same device-local log the chat does (addLocalTradeLog), so holdings, cash and the
 * trade list update through the same path, with the same Undo. Shares and price are recorded as typed.
 * Each problem is written beside the field it belongs to; the store itself refuses an oversell.
 */
export function LogTradeForm({
  onLogged,
  names = {},
  onBusy,
  symbol: startSymbol = '',
}: {
  onLogged?: (result: { id: string; message: string }) => void;
  names?: Record<string, string>;
  onBusy?: (busy: boolean) => void;
  /** The ticker to start with, as when Portfolio's opened holding asks to log a trade in it. */
  symbol?: string;
}) {
  const [side, setSide] = useState<'buy' | 'sell'>('buy');
  const [symbol, setSymbol] = useState(startSymbol);
  const [shares, setShares] = useState('');
  const [price, setPrice] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [errors, setErrors] = useState<Errors>({});
  const [done, setDone] = useState<{ id: string; message: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const sh = Number(shares);
    const pr = Number(price);
    const sym = symbol.trim().toUpperCase();
    const found: Errors = {};
    if (!sym) found.symbol = 'Enter a ticker.';
    if (!(sh > 0)) found.shares = 'Enter a number of shares above zero.';
    else if (!PLAIN_NUMBER.test(shares)) found.shares = 'Write the number of shares in digits, such as 1000 or 2.5.';
    if (!(pr > 0)) found.price = 'Enter a price above zero.';
    else if (!PLAIN_NUMBER.test(price)) found.price = 'Write the price in digits, such as 120.50.';
    setDone(null);
    if (Object.keys(found).length > 0) {
      setErrors(found);
      return;
    }
    // A ref, not the state: a second tap before the re-render would still see busy as false.
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    onBusy?.(true);
    setErrors({});
    const refused: Errors = {};
    let notice = '';
    let log;
    try {
      log = await addLocalTradeLog({
        side,
        symbol: sym,
        notional: sh * pr,
        shares: sh,
        price: pr,
        source: 'form',
        onRefused: (reason, field) => {
          refused[field ?? 'form'] = reason;
        },
        onNotice: (words) => {
          notice = words;
        },
      });
    } catch {
      setErrors({ form: 'Check your trade log before retrying this unconfirmed entry.' });
      return;
    } finally {
      busyRef.current = false;
      setBusy(false);
      onBusy?.(false);
    }
    if (!log) {
      setErrors(Object.keys(refused).length > 0 ? refused : { form: 'Could not log this. Check the ticker is one Lyra can read.' });
      return;
    }
    const result = {
      id: log.id,
      message: `Logged: ${side === 'buy' ? 'bought' : 'sold'} ${sh} ${sym} at ${pr}.${notice ? ` ${notice}` : ''} Undo it from the list below.`,
    };
    setDone(result);
    setShares('');
    setPrice('');
    onLogged?.(result);
  }

  const fields = [
    { key: 'symbol', label: 'Ticker', placeholder: 'e.g. NVDA', value: symbol, change: setSymbol },
    { key: 'shares', label: 'Shares', placeholder: 'e.g. 10', value: shares, change: setShares },
    { key: 'price', label: 'Price per share', placeholder: 'e.g. 120.50', value: price, change: setPrice },
  ] as const;
  const ticker = symbol.trim().toUpperCase();
  const validPair = PLAIN_NUMBER.test(shares) && PLAIN_NUMBER.test(price) && isTypedPair(Number(shares), Number(price));
  const amount = Number(shares) * Number(price);

  return (
    <form onSubmit={submit} noValidate className="grid gap-[12px]" aria-label="Log a trade">
      <Segmented<'buy' | 'sell'>
        label="Side"
        options={[{ value: 'buy', label: 'Bought' }, { value: 'sell', label: 'Sold' }]}
        value={side}
        onChange={(value) => { if (!busy) { setSide(value); setErrors({}); } }}
      />
      {fields.map(({ key, label, placeholder, value, change }) => (
        <label key={key} className="min-w-0">
          <span className={fieldLabelClass}>{label}</span>
          <input
            className={`w-full min-h-[44px] rounded-control border bg-panel px-[12px] text-body text-ink focus:border-blue focus:ring-4 focus:ring-blue-tint ${errors[key] ? 'border-negative' : 'border-line-strong'} ${key === 'symbol' ? 'uppercase placeholder:normal-case' : ''}`}
            value={value}
            disabled={busy}
            onChange={(event) => change(event.target.value)}
            placeholder={placeholder}
            inputMode={key === 'symbol' ? 'text' : 'decimal'}
            autoCapitalize={key === 'symbol' ? 'characters' : undefined}
            aria-invalid={errors[key] ? true : undefined}
            aria-describedby={errors[key] ? `log-trade-${key}-error` : undefined}
          />
          {key === 'symbol' && names[ticker] && <span className="mt-1 block text-xs text-ink-3">{names[ticker]}</span>}
          {errors[key] && <span id={`log-trade-${key}-error`} className="mt-1 block text-xs text-negative-soft">{errors[key]}</span>}
        </label>
      ))}
      {validPair && (
        <p className="text-sub text-ink-2">
          Cash {side === 'buy' ? 'out' : 'in'} <b>{ticker ? formatCurrency(amount, currencyForSymbol(ticker)) : amount.toFixed(2)}</b>.<br />Your Portfolio updates when you log it.
        </p>
      )}
      {errors.form && <p role="alert" className="text-sub text-negative-soft">{errors.form}</p>}
      <Action wide type="submit" disabled={busy} className="min-h-[44px]">{busy ? 'Logging...' : 'Log trade'}</Action>
      {done && <p role="status" className="text-sub text-positive">{done.message}</p>}
    </form>
  );
}
