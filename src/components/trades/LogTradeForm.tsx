'use client';

import { useState } from 'react';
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
  isTradeUndone,
}: {
  onLogged?: () => void;
  isTradeUndone?: (id: string) => boolean;
}) {
  const [side, setSide] = useState<'buy' | 'sell'>('buy');
  const [symbol, setSymbol] = useState('');
  const [shares, setShares] = useState('');
  const [price, setPrice] = useState('');
  const [busy, setBusy] = useState(false);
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
    setBusy(true);
    setErrors({});
    const refused: Errors = {};
    const log = await addLocalTradeLog({
      side,
      symbol: sym,
      notional: sh * pr,
      shares: sh,
      price: pr,
      source: 'form',
      onRefused: (reason, field) => {
        refused[field ?? 'form'] = reason;
      },
    });
    setBusy(false);
    if (!log) {
      setErrors(Object.keys(refused).length > 0 ? refused : { form: 'Could not log this. Check the ticker is one Lyra can read.' });
      return;
    }
    setDone({
      id: log.id,
      message: `Logged: ${side === 'buy' ? 'bought' : 'sold'} ${sh} ${sym} at ${pr}. Undo it from the list below.`,
    });
    setShares('');
    setPrice('');
    onLogged?.();
  }

  const field = 'min-h-[44px] rounded-cell border bg-panel px-2 py-1.5 text-[13px] text-ink outline-none focus:border-accent-border xl:min-h-0 xl:text-[12px]';
  const border = (n: FieldName) => (errors[n] ? 'border-negative' : 'border-line');
  const bind = (n: FieldName) => ({
    'aria-invalid': errors[n] ? true : undefined,
    'aria-describedby': errors[n] ? `log-trade-${n}-error` : undefined,
  });
  const note = (n: FieldName) =>
    errors[n] ? (
      <span id={`log-trade-${n}-error`} className="max-w-[11rem] text-[11px] leading-snug text-negative-soft">
        {errors[n]}
      </span>
    ) : null;

  return (
    <form onSubmit={submit} noValidate className="space-y-2 rounded-cell border border-line/70 bg-panel/60 p-2.5" aria-label="Log a trade">
      <p className="text-[11px] font-medium text-ink-2">Log a trade</p>
      <div className="flex flex-wrap items-start gap-2">
        <label className="flex flex-col gap-1 text-[10px] text-ink-3">
          Side
          <select className={`${field} border-line`} value={side} onChange={(e) => setSide(e.target.value === 'sell' ? 'sell' : 'buy')}>
            <option value="buy">Bought</option>
            <option value="sell">Sold</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[10px] text-ink-3">
          Ticker
          <input className={`${field} ${border('symbol')} w-24 uppercase placeholder:normal-case`} value={symbol} onChange={(e) => setSymbol(e.target.value)} placeholder="e.g. NVDA" autoCapitalize="characters" {...bind('symbol')} />
          {note('symbol')}
        </label>
        <label className="flex flex-col gap-1 text-[10px] text-ink-3">
          Shares
          <input className={`${field} ${border('shares')} w-24`} inputMode="decimal" value={shares} onChange={(e) => setShares(e.target.value)} placeholder="e.g. 10" {...bind('shares')} />
          {note('shares')}
        </label>
        <label className="flex flex-col gap-1 text-[10px] text-ink-3">
          Price per share
          <input className={`${field} ${border('price')} w-28`} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="e.g. 120.50" {...bind('price')} />
          {note('price')}
        </label>
        <button
          type="submit"
          disabled={busy}
          className="mt-[18px] min-h-[44px] min-w-[44px] rounded-cell border border-accent-border bg-accent-tint px-4 py-1.5 text-[13px] font-medium text-accent disabled:opacity-60 xl:min-h-0 xl:text-[12px]"
        >
          {busy ? 'Logging...' : 'Log trade'}
        </button>
      </div>
      {errors.form && (
        <p role="alert" className="text-[11px] text-negative-soft">
          {errors.form}
        </p>
      )}
      {done && !isTradeUndone?.(done.id) && (
        <p role="status" className="text-[11px] text-positive">
          {done.message}
        </p>
      )}
    </form>
  );
}
