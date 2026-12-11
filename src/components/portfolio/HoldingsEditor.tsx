'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { accountSave } from '@/lib/account-save';
import { ImportHoldings } from '@/components/portfolio/ImportHoldings';
import { TickerLogo } from '@/components/TickerLogo';
import { formatCurrency } from '@/lib/format';
import { addLocalHolding, loadLocalHoldings, removeLocalHolding, PORTFOLIO_CHANGED_EVENT } from '@/lib/local-portfolio';
import { currencyForSymbol } from '@/lib/symbols';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { SuggestionNote } from '@/components/SuggestionNote';
import { useUniverseSearch } from '@/lib/use-universe-search';
import type { DashboardData } from '@/types/scanner';

/**
 * Holdings on a phone: one question per screen, large controls. It writes through the same paths as
 * the portfolio page (/api/portfolio, the import route, or this device in Solo) and works out no
 * figures of its own.
 */

interface Row {
  id: string | null;
  symbol: string;
  quantity: number;
  price: number;
  fee: number;
  date: string;
  notes: string;
}

type Step = 'symbol' | 'quantity' | 'price' | 'check';
type Screen = { name: 'list' } | { name: 'form'; step: Step; editing: Row | null } | { name: 'remove'; row: Row };

const EMPTY = { symbol: '', quantity: '', price: '', fee: '', date: '' };
const primary =
  'min-h-[52px] w-full rounded-cell border border-accent-border bg-accent-tint px-4 text-sm font-semibold uppercase tracking-[0.12em] text-accent disabled:opacity-50';
const secondary = 'min-h-[48px] w-full rounded-cell border border-line-strong bg-panel px-4 text-sm font-semibold text-ink-2';
const field =
  'h-[56px] w-full rounded-cell border border-line-strong bg-panel px-3 font-mono text-lg text-ink-title outline-none focus:border-blue-focus/60';

const toNumber = (text: string) => Number(text.replace(/,/g, '').trim() || NaN);
const shares = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 4 });
const money = (value: number, symbol: string) => formatCurrency(value, currencyForSymbol(symbol));

export function HoldingsEditor({ data }: { data: DashboardData }) {
  const router = useRouter();
  const soloMode = data.mode === 'solo' ? true : data.mode === 'supabase' ? false : !isSupabaseConfigured();
  const fromAccount = data.generatedFrom === 'supabase';
  const [rows, setRows] = useState<Row[]>([]);
  const [screen, setScreen] = useState<Screen>({ name: 'list' });
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  useEffect(() => {
    function sync() {
      // Sample positions are never shown here: either the account's rows or this device's.
      setRows(
        fromAccount && !soloMode
          ? data.portfolio.map((h) => ({
              id: h.id ?? null,
              symbol: h.symbol,
              quantity: h.quantity,
              price: h.averagePrice,
              fee: h.brokerageFee ?? 0,
              date: h.purchaseDate ?? '',
              notes: h.notes ?? '',
            }))
          : loadLocalHoldings().map((h) => ({
              id: null,
              symbol: h.symbol,
              quantity: h.quantity,
              price: h.averageBuyPrice,
              fee: h.brokerageFee ?? 0,
              date: h.purchaseDate ?? '',
              notes: h.notes ?? '',
            })),
      );
    }
    sync();
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, sync);
    return () => window.removeEventListener(PORTFOLIO_CHANGED_EVENT, sync);
  }, [data.portfolio, fromAccount, soloMode]);

  const symbol = form.symbol.trim().toUpperCase();
  const quantity = toNumber(form.quantity);
  const price = toNumber(form.price);
  const suggestions = useUniverseSearch(symbol, 4);
  const lots = (code: string) => rows.filter((row) => row.symbol === code).length;

  const open = (next: Screen) => {
    setError('');
    setDone('');
    setScreen(next);
  };

  const startAdd = () => {
    setForm(EMPTY);
    open({ name: 'form', step: 'symbol', editing: null });
  };

  const startEdit = (row: Row) => {
    setForm({ symbol: row.symbol, quantity: String(row.quantity), price: row.price > 0 ? String(row.price) : '', fee: row.fee ? String(row.fee) : '', date: row.date.slice(0, 10) });
    open({ name: 'form', step: 'quantity', editing: row });
  };

  const send = async (url: string, method: string, body: unknown) => {
    const response = await accountSave(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return (await response.json()) as { ok: boolean; demo?: boolean; error?: string; failed?: { reason: string }[] };
  };

  const finish = (message: string) => {
    setScreen({ name: 'list' });
    setDone(message);
    router.refresh();
  };

  // A holding with no cost saved may be saved again without one.
  const stillNoCost = (editing: Row | null) => !!editing && !(editing.price > 0) && !form.price.trim();

  const save = async (editing: Row | null) => {
    setError('');
    const fee = form.fee.trim() ? toNumber(form.fee) : 0;
    if (!(fee >= 0)) {
      setError('Fees must be a number, zero or more.');
      return;
    }
    if (!editing && lots(symbol) > 0) {
      setError(`${symbol} is already in your holdings. Go back to the list and change it there.`);
      return;
    }
    setBusy(true);
    try {
      const noCost = stillNoCost(editing);
      // The device keeps "none saved" as 0; the account keeps it as null.
      const holding = { symbol, quantity, averageBuyPrice: noCost ? 0 : price, brokerageFee: fee, purchaseDate: form.date || undefined };
      // An account row is changed through the import route, which replaces one name without
      // touching the others and puts things back if the write fails.
      const result = editing?.id
        ? await send('/api/portfolio/import', 'POST', { holdings: [noCost ? { ...holding, averageBuyPrice: null } : holding], ifHeld: 'replace' })
        : editing
          ? { ok: false, demo: true }
          : await send('/api/portfolio', 'POST', holding);
      if (!result.ok) {
        if (!result.demo) {
          setError(result.failed?.[0]?.reason || result.error || 'Could not save. Try again.');
          return;
        }
        if (!addLocalHolding({ ...holding, notes: editing?.notes || undefined })) {
          setError('Could not save on this device. Check browser storage and try again.');
          return;
        }
      }
      finish(`Saved ${symbol}.`);
    } catch {
      setError('Could not save. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (row: Row) => {
    setError('');
    setBusy(true);
    try {
      if (row.id) {
        const result = await send('/api/portfolio', 'DELETE', { id: row.id });
        if (!result.ok) {
          setError(result.error || `Could not remove ${row.symbol}. Try again.`);
          return;
        }
        setRows((prev) => prev.filter((r) => r.id !== row.id));
      } else if (!removeLocalHolding(row.symbol)) {
        setError(`Could not remove ${row.symbol} on this device.`);
        return;
      }
      finish(`Removed ${row.symbol}.`);
    } catch {
      setError('Could not remove it. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const alert = error && (
    <p role="alert" className="text-sm text-negative">
      {error}
    </p>
  );

  if (screen.name === 'remove') {
    const { row } = screen;
    return (
      <section className="terminal-panel mx-auto grid w-full max-w-md gap-3 rounded-panel p-4">
        <h1 className="text-xl font-semibold text-ink">Remove {row.symbol}?</h1>
        <p className="text-sm text-ink-2">
          {shares(row.quantity)} shares{row.price > 0 ? ` bought at ${money(row.price, row.symbol)}` : ', no cost saved'}. This takes it out of your holdings.
        </p>
        {alert}
        <button type="button" className={`${primary} border-negative/50 bg-negative/10 text-negative`} disabled={busy} onClick={() => remove(row)}>
          {busy ? 'Removing...' : `Remove ${row.symbol}`}
        </button>
        <button type="button" className={secondary} onClick={() => open({ name: 'list' })}>
          Keep it
        </button>
      </section>
    );
  }

  if (screen.name === 'form') {
    const { step, editing } = screen;
    const go = (next: Step) => open({ name: 'form', step: next, editing });
    const back = () => {
      if (step === 'check') go('price');
      else if (step === 'price') go('quantity');
      else if (step === 'quantity' && !editing) go('symbol');
      else open({ name: 'list' });
    };
    const ready = step === 'symbol' ? /^[A-Z0-9][A-Z0-9.-]{0,11}$/.test(symbol) : step === 'quantity' ? quantity > 0 : step === 'price' ? price > 0 || stillNoCost(editing) : !busy;
    const next = () => {
      if (!ready) return;
      if (step === 'symbol') go('quantity');
      else if (step === 'quantity') go('price');
      else if (step === 'price') go('check');
      else void save(editing);
    };

    return (
      <section className="terminal-panel mx-auto w-full max-w-md rounded-panel p-4">
        <button type="button" onClick={back} className="mb-2 inline-flex min-h-[44px] items-center gap-1 pr-4 text-sm text-ink-2">
          <ChevronLeft size={18} /> Back
        </button>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            next();
          }}
        >
          {step === 'symbol' && (
            <>
              <label className="grid gap-2">
                <span className="text-xl font-semibold text-ink">Which share?</span>
                <input
                  key="symbol"
                  autoFocus
                  autoComplete="off"
                  autoCapitalize="characters"
                  className={field}
                  placeholder="e.g. NVDA"
                  value={form.symbol}
                  onChange={(e) => setForm({ ...form, symbol: e.target.value.toUpperCase() })}
                />
              </label>
              {suggestions.map((s) => (
                <button
                  key={s.symbol}
                  type="button"
                  className={`${secondary} flex items-center gap-2 text-left`}
                  onClick={() => {
                    setForm({ ...form, symbol: s.symbol });
                    go('quantity');
                  }}
                >
                  <TickerLogo symbol={s.symbol} companyName={s.name} size={24} />
                  <span className="font-mono text-ink">{s.symbol}</span>
                  <span className="truncate text-xs text-ink-3">{s.name}</span>
                  <SuggestionNote stock={s} />
                </button>
              ))}
            </>
          )}
          {step === 'quantity' && (
            <label className="grid gap-2">
              <span className="text-xl font-semibold text-ink">How many {symbol} shares?</span>
              <input key="quantity" autoFocus inputMode="decimal" className={field} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
            </label>
          )}
          {step === 'price' && (
            <label className="grid gap-2">
              <span className="text-xl font-semibold text-ink">
                Average price paid per share ({currencyForSymbol(symbol)})
              </span>
              <input key="price" autoFocus inputMode="decimal" className={field} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
              {editing && !(editing.price > 0) && <span className="text-sm text-ink-3">No cost saved. Leave this empty to keep it that way.</span>}
            </label>
          )}
          {step === 'check' && (
            <>
              <h1 className="text-xl font-semibold text-ink">Check and save</h1>
              <p className="text-base text-ink-title">
                {shares(quantity)} {symbol}{stillNoCost(editing) ? ', no cost saved' : ` at ${money(price, symbol)} each`}
              </p>
              <details>
                <summary className="min-h-[44px] cursor-pointer py-3 text-sm text-blue-info">Fees or purchase date (optional)</summary>
                <div className="grid gap-3">
                  <label className="grid gap-1 text-sm text-ink-2">
                    Brokerage and fees
                    <input inputMode="decimal" className={field} value={form.fee} onChange={(e) => setForm({ ...form, fee: e.target.value })} />
                  </label>
                  <label className="grid gap-1 text-sm text-ink-2">
                    Purchase date
                    <input type="date" className={field} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
                  </label>
                </div>
              </details>
              {editing?.id && editing.notes && ((!stillNoCost(editing) && price !== editing.price) || form.date !== editing.date.slice(0, 10)) && (
                <p className="text-sm text-ink-3">The note on this holding is not carried over when the price or purchase date changes.</p>
              )}
            </>
          )}
          {alert}
          {/* Next waits on the reader at the first three steps; say what it waits for. */}
          {!ready && step !== 'check' && (
            <p id="holding-next-why" className="text-xs text-ink-3">
              {step === 'symbol' ? 'Type a ticker symbol, like NVDA, to go on.' : step === 'quantity' ? 'Enter how many shares you hold to go on.' : 'Enter the price you paid to go on.'}
            </p>
          )}
          <button
            type="submit"
            className={`${primary} aria-disabled:opacity-50`}
            disabled={step === 'check' && !ready}
            aria-disabled={!ready}
            aria-describedby={!ready && step !== 'check' ? 'holding-next-why' : undefined}
          >
            {step === 'check' ? (busy ? 'Saving...' : 'Save') : 'Next'}
          </button>
        </form>
      </section>
    );
  }

  return (
    <div className="mx-auto grid w-full max-w-md gap-3">
      <section className="terminal-panel overflow-hidden rounded-panel">
        <h1 className="border-b border-line px-4 py-3 text-sm font-semibold uppercase tracking-[0.14em] text-ink-title">Your holdings</h1>
        {done && (
          <p role="status" className="px-4 pt-3 text-sm text-positive">
            {done}
          </p>
        )}
        {rows.length === 0 ? (
          <p className="px-4 py-4 text-sm text-ink-2">
            {fromAccount || soloMode ? 'No holdings yet. Add one, or import a broker file below.' : 'Your holdings could not be read just now. Try again shortly.'}
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((row, index) => (
              <li key={row.id ?? `${row.symbol}-${index}`} className="grid gap-2 px-4 py-3">
                <div className="flex items-center gap-2">
                  <TickerLogo symbol={row.symbol} companyName={row.symbol} size={28} />
                  <span className="font-mono text-lg font-semibold text-ink">{row.symbol}</span>
                  <span className="ml-auto text-right text-sm text-ink-2">
                    {shares(row.quantity)} {row.price > 0 ? `at ${money(row.price, row.symbol)}` : 'shares, no cost saved'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {lots(row.symbol) === 1 ? (
                    <button type="button" className={secondary} aria-label={`Change ${row.symbol}`} onClick={() => startEdit(row)}>
                      Change
                    </button>
                  ) : (
                    <span className="self-center text-xs text-ink-3">Bought more than once</span>
                  )}
                  <button type="button" className={secondary} aria-label={`Remove ${row.symbol}`} onClick={() => open({ name: 'remove', row })}>
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <button type="button" className={primary} onClick={startAdd}>
        Add a holding
      </button>
      <section className="terminal-panel rounded-panel p-3">
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-[0.14em] text-ink-title">Import a broker file</h2>
        <ImportHoldings heldSymbols={[...new Set(rows.map((row) => row.symbol))]} />
      </section>
    </div>
  );
}
