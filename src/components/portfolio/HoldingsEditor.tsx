'use client';

import { useEffect, useRef, useState } from 'react';
import { currencyLabel } from '@/lib/money-named';
import { useRouter } from 'next/navigation';
import { Action, EmptyState, ListCard, RowActions, SourceLine, TextAction, TickerRow } from '@/components/ScreenKit';
import { PageHeader, TextField, compactFieldClass, fieldLabelClass } from '@/components/ScreenKitForms';
import { HoldingSubmit } from '@/components/portfolio/HoldingSubmit';
import { companyLine, groupsBySymbol } from '@/lib/group-names';
import { howItWorks } from '@/lib/how-it-works-links';
import { localDayIso, writtenDay } from '@/lib/local-day';
import { deviceTimezone } from '@/lib/timezone';
import { accountSave } from '@/lib/account-save';
import { ImportHoldings } from '@/components/portfolio/ImportHoldings';
import { TickerLogo } from '@/components/TickerLogo';
import { formatSharePrice, formatShares } from '@/lib/format';
import { addLocalHolding, loadLocalHoldings, removeLocalHolding, PORTFOLIO_CHANGED_EVENT } from '@/lib/local-portfolio';
import { tradeCurrency, normaliseSymbol } from '@/lib/symbols';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { SuggestionNote } from '@/components/SuggestionNote';
import { useUniverseSearch } from '@/lib/use-universe-search';
import { takeHandOver } from '@/lib/hand-over';
import type { DashboardData } from '@/types/scanner';

/**
 * Holdings on a phone: one compact form, plus the shared broker review. It writes through the same paths as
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

type Screen = { name: 'list' } | { name: 'import' } | { name: 'form'; editing: Row | null } | { name: 'remove'; row: Row };

const EMPTY = { symbol: '', quantity: '', price: '', fee: '', date: '', notes: '', noCost: false };
const frame = 'mx-auto grid w-full min-w-0 max-w-lg gap-4';
const how = howItWorks('watchlistPortfolio');

// Accept pasted thousands separators, but do not silently turn a decimal comma into a larger order.
function toNumber(text: string) {
  const value = text.trim();
  if (!/^(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+)$/.test(value)) return NaN;
  const n = Number(value.replace(/,/g, ''));
  return Number.isFinite(n) ? n : NaN;
}
const shares = formatShares;
const money = (value: number, symbol: string) => formatSharePrice(value, tradeCurrency(symbol));

export function HoldingsEditor({ data }: { data: DashboardData }) {
  const router = useRouter();
  const soloMode = data.mode === 'solo' ? true : data.mode === 'supabase' ? false : !isSupabaseConfigured();
  // A visitor on Look around reads the real market with no account: what they hold is on this device.
  const fromAccount = data.generatedFrom === 'supabase' && !data.lookAround;
  const top = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [more, setMore] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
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
      setReady(true);
    }
    sync();
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, sync);
    return () => window.removeEventListener(PORTFOLIO_CHANGED_EVENT, sync);
  }, [data.portfolio, fromAccount, soloMode]);

  const symbol = normaliseSymbol(form.symbol);
  const quantity = toNumber(form.quantity);
  const price = toNumber(form.price);
  const suggestions = useUniverseSearch(suggesting ? form.symbol : '', 4);
  const lots = (code: string) => rows.filter((row) => row.symbol === code).length;

  const open = (next: Screen) => {
    setError('');
    setDone('');
    setMore(false);
    setSuggesting(false);
    setScreen(next);
    window.requestAnimationFrame(() => top.current?.focus());
  };

  const startAdd = () => {
    setForm(EMPTY);
    open({ name: 'form', editing: null });
  };

  // Another page hands over one holding (hand-over.ts), and its form opens instead of the list. Edit on an opened
  // holding hands over that holding. Portfolio, Home and the trade log hand over one whose purchase date is
  // missing, and the date box shows. Once, when the rows are read.
  const askedFor = useRef(false);
  useEffect(() => {
    if (!ready || askedFor.current) return;
    askedFor.current = true;
    // Both are read, so neither is left behind for a later visit.
    const dateFor = normaliseSymbol(takeHandOver('purchase-date') ?? '');
    const editFor = normaliseSymbol(takeHandOver('edit-holding') ?? '');
    const wanted = dateFor || editFor;
    // Only a name held as one row. A name bought more than once has no Edit in the list, because its
    // form saves one row in place of the name's whole record: the link must not go around that.
    const held = wanted ? rows.filter((candidate) => candidate.symbol === wanted) : [];
    const row = held.length === 1 && !(dateFor && held[0].date) ? held[0] : undefined;
    if (!row) return;
    setForm({ symbol: row.symbol, quantity: String(row.quantity), price: row.price > 0 ? String(row.price) : '', fee: row.fee ? String(row.fee) : '', date: row.date.slice(0, 10), notes: row.notes, noCost: !(row.price > 0) });
    setError('');
    setDone('');
    setSuggesting(false);
    setScreen({ name: 'form', editing: row });
    setMore(Boolean(dateFor));
  }, [ready, rows]);

  const startEdit = (row: Row) => {
    setForm({ symbol: row.symbol, quantity: String(row.quantity), price: row.price > 0 ? String(row.price) : '', fee: row.fee ? String(row.fee) : '', date: row.date.slice(0, 10), notes: row.notes, noCost: !(row.price > 0) });
    open({ name: 'form', editing: row });
  };

  const send = async (url: string, method: string, body: unknown) => {
    const response = await accountSave(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, 'device');
    return (await response.json()) as { ok: boolean; demo?: boolean; error?: string; failed?: { reason: string }[] };
  };

  const finish = (message: string) => {
    open({ name: 'list' });
    setDone(message);
    router.refresh();
  };

  const fee = form.noCost || !form.fee.trim() ? 0 : toNumber(form.fee);
  const editing = screen.name === 'form' ? screen.editing : null;
  // A new holding may be saved with no cost where the book is kept on this device: Solo, and a visitor on Look around.
  const canSkipCost = editing ? !(editing.price > 0) : soloMode || data.lookAround === true;
  const wait =
    !/^[A-Z0-9][A-Z0-9.-]{0,11}$/.test(symbol) || /\s/.test(form.symbol.trim()) ? 'Type a ticker symbol, like NVDA, to go on.'
    : !editing && lots(symbol) > 0 ? `${symbol} is already in your holdings. Go back to the list and change it there.`
    : !(quantity > 0) ? 'Enter how many shares you hold to go on.'
    : !form.noCost && !(price > 0) ? 'Enter the price you paid to go on.'
    : !(fee >= 0) ? 'Fees must be a number, zero or more.'
    : form.date && form.date > localDayIso(new Date(), deviceTimezone()) ? 'That date is in the future. Pick today or an earlier day.'
    : undefined;

  const save = async () => {
    if (busy || wait) return;
    setError('');
    setBusy(true);
    try {
      const noCost = form.noCost;
      // The device keeps "none saved" as 0; the account keeps it as null.
      const holding = { symbol, quantity, averageBuyPrice: noCost ? 0 : price, brokerageFee: fee, purchaseDate: form.date || undefined, notes: form.notes || undefined };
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
        if (!addLocalHolding(holding)) {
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

  const back = () => {
    if (!busy) open({ name: 'list' });
  };
  const importLink = <TextAction label="Import from a broker" disabled={busy} onClick={() => open({ name: 'import' })} />;

  if (screen.name === 'import') {
    return (
      <div ref={top} tabIndex={-1} className={frame}>
        <PageHeader title="Import from a broker" onBack={back} />
        <ImportHoldings held={rows} onView={back} onSaving={setBusy} />
      </div>
    );
  }

  if (screen.name === 'remove') {
    const { row } = screen;
    return (
      <div ref={top} tabIndex={-1} className={frame}>
        <PageHeader title={`Remove ${row.symbol}?`} onBack={back} />
        <p className="text-body text-ink-2">
          {shares(row.quantity)} shares{row.price > 0 ? ` bought at ${money(row.price, row.symbol)}` : ', no cost saved'}. This takes it out of your holdings.
        </p>
        {alert}
        <button type="button" className="min-h-11 w-full rounded-control border border-negative/50 bg-negative-tint px-3 text-body font-semibold text-negative-soft" disabled={busy} onClick={() => remove(row)}>
          {busy ? 'Removing…' : `Remove ${row.symbol}`}
        </button>
        <Action quiet wide disabled={busy} onClick={back}>Keep it</Action>
      </div>
    );
  }

  if (screen.name === 'form') {
    const title = editing ? `Edit ${symbol}` : 'Add holding';
    const notesAllowed = !editing?.id;
    return (
      <div ref={top} tabIndex={-1} className={frame}>
        <PageHeader title={title} onBack={back} />
        <form noValidate onSubmit={(event) => { event.preventDefault(); void save(); }}>
          <fieldset disabled={busy} className="grid min-w-0 gap-3">
            {!editing && (
              <div
                className="relative"
                onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setSuggesting(false); }}
              >
                <TextField
                  compact label="Ticker" value={form.symbol}
                  onChange={(value) => { setSuggesting(true); setForm({ ...form, symbol: value.toUpperCase() }); }}
                  input={{
                    autoComplete: 'off', autoCapitalize: 'characters', name: 'symbol',
                    onFocus: () => setSuggesting(true),
                    onKeyDown: (event) => { if (event.key === 'Escape') setSuggesting(false); },
                  }}
                />
                {suggesting && form.symbol.trim() && suggestions.length > 0 && (
                  <div className="absolute top-full z-20 mt-1 w-full rounded-panel border border-line-strong bg-panel shadow-lg">
                    {suggestions.map((stock) => (
                      <button
                        key={stock.symbol} type="button"
                        className="flex min-h-11 w-full items-center gap-2 px-2 py-1.5 text-left hover:bg-well"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => {
                          setForm({ ...form, symbol: stock.symbol });
                          setSuggesting(false);
                          top.current?.querySelector<HTMLInputElement>('[name="quantity"]')?.focus();
                        }}
                      >
                        <TickerLogo symbol={stock.symbol} companyName={stock.name} size={24} />
                        <span className="text-sub font-semibold text-ink">{stock.symbol}</span>
                        <span className="truncate text-xs text-ink-3">{stock.name}</span>
                        <SuggestionNote stock={stock} />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            <TextField compact label="Quantity" inputMode="decimal" input={{ name: 'quantity' }} value={form.quantity} onChange={(quantity) => setForm({ ...form, quantity })} />
            <label className="grid min-w-0">
              <span className={fieldLabelClass}>Average buy price{symbol && currencyLabel(tradeCurrency(symbol)) && ` (${currencyLabel(tradeCurrency(symbol))})`}</span>
              <input
                className={compactFieldClass} inputMode="decimal" name="averageBuyPrice" value={form.noCost ? '' : form.price}
                disabled={form.noCost} onChange={(event) => setForm({ ...form, price: event.target.value })}
              />
            </label>
            {canSkipCost && (
              <label className="flex min-h-11 items-center gap-2 text-sub text-ink">
                <input type="checkbox" className="h-5 w-5 accent-blue" checked={form.noCost} onChange={(event) => setForm({ ...form, noCost: event.target.checked })} />
                I don&apos;t know my cost
              </label>
            )}
            <button
              type="button" className="min-h-11 min-w-11 justify-self-start text-left text-sub font-medium text-blue-info"
              aria-controls="edit-holding-more" aria-expanded={more} onClick={() => setMore(!more)}
            >
              {more ? 'Less' : 'More'}
            </button>
            <div id="edit-holding-more" className={more ? 'grid min-w-0 gap-3' : 'hidden'}>
              <label className="grid min-w-0">
                <span className={fieldLabelClass}>Brokerage / fees</span>
                <input className={compactFieldClass} inputMode="decimal" disabled={form.noCost} value={form.noCost ? '' : form.fee} onChange={(event) => setForm({ ...form, fee: event.target.value })} />
              </label>
              {form.noCost && <p className="text-xs text-ink-3">With no cost saved, fees are left out too.</p>}
              <label className="grid min-w-0">
                <span className={fieldLabelClass}>Purchase date</span>
                <input type="date" className={compactFieldClass} value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} />
              </label>
              {notesAllowed && <TextField compact label="Notes" input={{ maxLength: 500 }} value={form.notes} onChange={(notes) => setForm({ ...form, notes })} />}
            </div>
            {editing?.id && editing.notes && ((!form.noCost && price !== editing.price) || form.date !== editing.date.slice(0, 10)) && (
              <p className="text-sub text-ink-3">The note on this holding is not carried over when the price or purchase date changes.</p>
            )}
            {!wait && <p className="text-sub text-ink-2">{shares(quantity)} {symbol}{form.noCost ? ', no cost saved' : ` at ${money(price, symbol)} each`}</p>}
            {alert}
            <HoldingSubmit label={editing ? 'Save' : 'Add holding'} wait={wait} busy={busy} />
          </fieldset>
        </form>
        {!editing && <div className="border-t border-line">{importLink}</div>}
        <SourceLine words={notesAllowed ? 'Fees, date and a note are behind More.' : 'Fees and date are behind More.'} href={how} />
      </div>
    );
  }

  const groups = groupsBySymbol(data.tickers ?? []);
  const companies = new Map([...(data.signals ?? []), ...(data.tickers ?? [])].filter((item) => item.companyName && item.companyName !== item.symbol).map((item) => [item.symbol, item.companyName]));
  const actions = (
    <div className="w-full text-center">
      <Action wide onClick={startAdd}>Add holding</Action>
      {importLink}
    </div>
  );
  return (
    <div ref={top} tabIndex={-1} className={frame}>
      <PageHeader title="Your holdings" backHref="/portfolio" />
      {done && <p role="status" className="text-sub text-positive">{done}</p>}
      {!ready ? <p role="status" className="text-sub text-ink-3">Reading your holdings…</p> : rows.length === 0 ? (
        <div className="terminal-panel rounded-card">
          {/* A read that failed comes back with no rows too: it is said as a failed read, never as an empty book. */}
          {!data.unavailable && (fromAccount || soloMode || data.lookAround) ? (
            <EmptyState line="No holdings yet." second="Add one to see what it is worth." action={actions} />
          ) : (
            <EmptyState line="Could not read your holdings." second="Try again shortly." action={actions} />
          )}
        </div>
      ) : (
        <>
          <ListCard label="Holdings">
            {rows.map((row, index) => {
              const multiple = lots(row.symbol) > 1;
              return (
                <TickerRow
                  key={row.id ?? `${row.symbol}-${index}`}
                  symbol={row.symbol} company={companyLine(companies.get(row.symbol), groups[row.symbol])}
                  value={`${shares(row.quantity)} shares`} sub={row.price > 0 ? `At ${money(row.price, row.symbol)}` : 'No cost saved'}
                  openLabel={multiple ? `${row.symbol} details, ${shares(row.quantity)} shares${row.date ? ` on ${writtenDay(row.date.slice(0, 10))}` : ''}` : undefined}
                  opened={
                    <>
                      {row.date && <p>Bought {writtenDay(row.date.slice(0, 10))}</p>}
                      {row.fee > 0 && <p>Fees {money(row.fee, row.symbol)}</p>}
                      {row.notes && <p className="break-words">{row.notes}</p>}
                      {multiple && <p className="text-xs text-ink-3">Bought more than once</p>}
                      <RowActions>
                        {!multiple && <TextAction label="Edit" ariaLabel={`Edit ${row.symbol}`} onClick={() => startEdit(row)} />}
                        <TextAction label="Remove" ariaLabel={`Remove ${row.symbol}`} danger onClick={() => open({ name: 'remove', row })} />
                      </RowActions>
                    </>
                  }
                />
              );
            })}
          </ListCard>
          {actions}
        </>
      )}
      {ready && <SourceLine words={rows.length === 0 ? 'Nothing is saved until you add it.' : 'Tap a holding to open its details.'} href={how} />}
    </div>
  );
}
