'use client';

import { useState } from 'react';
import { addLocalTradeLog } from '@/lib/local-trades';

/**
 * A plain "Log a trade" form for Solo, where there is no account and chat was the only way in.
 * It writes the same device-local log the chat does (addLocalTradeLog), so holdings, cash and the
 * trade list update through the same path, with the same Undo. Shares and price are recorded as typed.
 */
export function LogTradeForm({ onLogged }: { onLogged?: () => void }) {
  const [side, setSide] = useState<'buy' | 'sell'>('buy');
  const [symbol, setSymbol] = useState('');
  const [shares, setShares] = useState('');
  const [price, setPrice] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const sh = Number(shares);
    const pr = Number(price);
    const sym = symbol.trim().toUpperCase();
    if (!sym || !(sh > 0) || !(pr > 0)) {
      setMessage({ ok: false, text: 'Enter a ticker, a number of shares and a price above zero.' });
      return;
    }
    setBusy(true);
    setMessage(null);
    let refused: string | null = null;
    const log = await addLocalTradeLog({
      side,
      symbol: sym,
      notional: sh * pr,
      shares: sh,
      price: pr,
      source: 'form',
      onRefused: (reason) => {
        refused = reason;
      },
    });
    setBusy(false);
    if (!log) {
      setMessage({
        ok: false,
        text: refused ?? 'Could not log this. Check the ticker is one Lyra can read, and that a sale is not more than you hold.',
      });
      return;
    }
    setMessage({ ok: true, text: `Logged: ${side} ${sh} ${sym} at ${pr}. Undo it from the list below.` });
    setShares('');
    setPrice('');
    onLogged?.();
  }

  const field = 'rounded-cell border border-line bg-panel px-2 py-1.5 text-[12px] text-ink outline-none focus:border-accent-border';
  return (
    <form onSubmit={submit} className="space-y-2 rounded-cell border border-line/70 bg-panel/60 p-2.5" aria-label="Log a trade">
      <p className="text-[11px] font-medium text-ink-2">Log a trade</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-[10px] text-ink-3">
          Side
          <select className={field} value={side} onChange={(e) => setSide(e.target.value === 'sell' ? 'sell' : 'buy')}>
            <option value="buy">Bought</option>
            <option value="sell">Sold</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[10px] text-ink-3">
          Ticker
          <input className={`${field} w-24 uppercase`} value={symbol} onChange={(e) => setSymbol(e.target.value)} placeholder="NVDA" autoCapitalize="characters" />
        </label>
        <label className="flex flex-col gap-1 text-[10px] text-ink-3">
          Shares
          <input className={`${field} w-24`} inputMode="decimal" value={shares} onChange={(e) => setShares(e.target.value)} placeholder="10" />
        </label>
        <label className="flex flex-col gap-1 text-[10px] text-ink-3">
          Price per share
          <input className={`${field} w-28`} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="120.50" />
        </label>
        <button
          type="submit"
          disabled={busy}
          className="rounded-cell border border-accent-border bg-accent-tint px-3 py-1.5 text-[12px] font-medium text-accent disabled:opacity-60"
        >
          {busy ? 'Logging...' : 'Log trade'}
        </button>
      </div>
      {message && (
        <p role="status" className={`text-[11px] ${message.ok ? 'text-positive' : 'text-negative-soft'}`}>
          {message.text}
        </p>
      )}
    </form>
  );
}
