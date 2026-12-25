'use client';

import { tradeCurrency } from '@/lib/symbols';
import { dayLabel, writtenDay } from '@/lib/local-day';
import { BookOpen, Plus } from 'lucide-react';
import { Action, ICON, IconTile, Tag, TextAction } from '@/components/ScreenKit';
import { ConfirmSheet, Sheet } from '@/components/ScreenKitForms';
import { TickerLogo } from '@/components/TickerLogo';
import Link from 'next/link';
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { clockTime, formatNumber, formatSessionDay, formatSharePrice, formatShares, formatWholeMoney } from '@/lib/format';
import { LoggedWords, LogTradeForm, type LoggedTrade } from '@/components/trades/LogTradeForm';
import { TradeJournal } from '@/components/trades/TradeJournal';
import { loggedDay, savedDay, savedDayWords } from '@/components/trades/trade-day';
import { takeHandOver } from '@/lib/hand-over';
import { SOLO_TRADE_SENT } from '@/lib/solo-trade-words';
import { sortedTableRows, TableHeading, useTableSort } from '@/components/tables/heading';
import {
  loadLocalTradeLogs,
  undoLocalTradeLog,
  undoReach,
  undoRefusal,
  rateWords,
  LOCAL_TRADE_ID_PREFIX,
  TRADES_CHANGED_EVENT,
} from '@/lib/local-trades';

/**
 * What the undo sheet says will happen, before anything changes. A holding still exactly as the trade
 * left it goes back whole. Once the reader has changed it, only the trade's own shares move, and the
 * sheet says so. An account's book (or a log Lyra cannot read back) is not checked here, so the sheet
 * says both cases.
 */
export function undoLines(log: { id: string; symbol: string; side: string; quantity_delta: number }): string[] {
  const local = log.id.startsWith(LOCAL_TRADE_ID_PREFIX) ? loadLocalTradeLogs().find(({ id }) => id === log.id) : undefined;
  // An undo this device would refuse says why here, before the reader confirms.
  const refused = local ? undoRefusal(local) : null;
  if (refused) return refused;
  const reach = local ? undoReach(local) : 'unknown';
  const shares = formatShares(Math.abs(log.quantity_delta));
  const moves = log.side === 'buy' ? `only its ${shares} shares come off` : `only its ${shares} shares go back on`;
  const kept = 'The trade stays in the log, marked Undone.';
  if (reach === 'whole') return ['Your holding and any saved cash balance go back to what they were.', kept];
  if (reach === 'shares') return [`You changed ${log.symbol} since this trade, so ${moves}.`, 'Any saved cash it moved goes back.', kept];
  return [`If you changed ${log.symbol} since this trade, ${moves}.`, 'Otherwise your holding goes back to what it was.', 'Any saved cash it moved goes back.', kept];
}

interface TradeLog {
  id: string;
  symbol: string;
  side: string;
  notional_value: number;
  quantity_delta: number;
  fill_price: number;
  cash_delta: number;
  status: 'applied' | 'undone';
  source: string | null;
  created_at: string;
  undone_at: string | null;
  /** The day saved with the trade (YYYY-MM-DD). `savedDay` says whether the reader gave it. */
  traded_on?: string | null;
  /** A brokerage fee the reader typed; already inside cash_delta. */
  fee?: number;
  /** What the trade was priced in. Null on rows from before migration 027: the live database holds no account trade logs, so none is read as dollars. */
  currency?: string | null;
  /** Device trades: what the trade moved the saved cash by, in the cash's currency, and the rate used. Null = left alone. */
  cash_moved?: number | null;
  cash_currency?: string;
  fx_rate?: number;
  fx_session?: string;
  /** Who published the rate, saved with the trade. Absent on trades logged before it was kept. */
  fx_source?: string;
  /** Device trades: why the saved cash was left alone, as a phrase. */
  cash_why?: string;
}

/** Under the cash figure: the converted amount and its rate, or that the cash was left alone. */
function cashLine(log: TradeLog, currency: string): string | null {
  if (log.cash_moved === null) return log.cash_why ? `Your saved cash was not changed, since ${log.cash_why}` : 'Your saved cash was not changed';
  // No "per unknown": a rate line needs a real currency code on both sides.
  if (!/^[A-Z]{3}$/.test(currency)) return null;
  if (typeof log.cash_moved !== 'number' || !log.cash_currency || log.cash_currency === currency || !log.fx_rate) return null;
  // The source saved with the trade. A trade logged before it was kept has none: every rate then was read from
  // Yahoo Finance (src/lib/fx.ts), so those say so.
  const from = [log.fx_source || 'Yahoo Finance', formatSessionDay(log.fx_session)].filter(Boolean).join(', ');
  return `${formatSharePrice(Math.abs(log.cash_moved), log.cash_currency)} of your cash, at ${rateWords(log.fx_rate)} ${log.cash_currency} per ${currency} (${from})`;
}

/** A trade with no saved currency takes its listing's (.AX is AUD, a plain US symbol USD); any other name is 'unknown' and its amounts show as plain numbers. */
function currencyOfTrade(log: TradeLog): string {
  return tradeCurrency(log.symbol, log.currency);
}

const known = (code: string): boolean => /^[A-Z]{3}$/.test(code);

function tradeAmount(amount: number, code: string): string {
  return known(code)
    ? formatSharePrice(amount, code)
    : `${formatNumber(amount, 2)} (currency unknown)`;
}

/** Cash as the render writes it, "-US$2,404": no ".00" on a whole amount, and the cents kept when there are any (a fee, part shares). */
function cashAmount(amount: number, code: string): string {
  const whole = Math.round(amount * 100) % 100 === 0;
  return whole && known(code) ? formatWholeMoney(amount, code) : tradeAmount(amount, code);
}

/**
 * Persistent trade-log surface. The chat confirm-to-act flow logs buys and offers an inline undo,
 * but that lived only in the ephemeral chat bubble - once chat closed, a logged trade had no
 * reversal path. This reads user_trade_logs (RLS-scoped) newest-first and offers a durable Undo
 * per applied row, calling DELETE /api/trades (undo is reverse-chronological per symbol).
 */
/** "Tue 8 Dec", and an older year written out: "8 Dec 2025". */
const dayOut = (day: string): string => (day.slice(0, 4) === String(new Date().getFullYear()) ? dayLabel(day) : writtenDay(day));

/** The day the reader gave, or that none was given. */
const tradeDay = (log: TradeLog): string => savedDayWords(log, dayOut);

/** The same, with when it was logged where the reader gave no day. */
function tradeDate(log: TradeLog): string {
  const saved = savedDay(log);
  if (saved.kind === 'given') return tradeDay(log);
  const time = new Date(log.created_at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  return saved.kind === 'none' ? `day not given, logged ${dayOut(loggedDay(log))} ${time}` : `${tradeDay(log)} ${time}`;
}

export function TradeLogView({ solo = false, names = {} }: { solo?: boolean; names?: Record<string, string> }) {
  const [logging, setLogging] = useState(false);
  // The stock whose page sent the reader here (hand-over.ts). Kept only while the form it opened is up.
  const [startWith, setStartWith] = useState('');
  const [saving, setSaving] = useState(false);
  const [logged, setLogged] = useState<LoggedTrade | null>(null);
  const [journalId, setJournalId] = useState<string | null>(null);
  const [undoId, setUndoId] = useState<string | null>(null);
  const { sort, toggle } = useTableSort<'when' | 'trade'>();
  const [logs, setLogs] = useState<TradeLog[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  // The last read of the list did not come back, so a trade just saved cannot be looked for in it.
  const [unread, setUnread] = useState(false);
  const [demo, setDemo] = useState(false);
  const [reversed, setReversed] = useState<(Pick<TradeLog, 'id' | 'symbol'> & { note?: string }) | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    if (solo) {
      setDemo(true);
      setLogs(loadLocalTradeLogs());
      return;
    }
    try {
      const res = await fetch('/api/trades');
      const data = await res.json();
      if (data.demo) {
        // Solo/demo deployment - the log lives in this browser (local-trades.ts), so read
        // it back instead of rendering a dead-end banner over an empty table.
        setDemo(true);
        setLogs(loadLocalTradeLogs());
        return;
      }
      if (res.status === 401) {
        // Audit V4-043: signed out is not an error - say what the page holds and how to get in.
        setSignedOut(true);
        setUnread(true);
        setLogs([]);
        return;
      }
      if (!res.ok || !data.ok) {
        setError(data.error || 'Could not load your trade log.');
        setUnread(true);
        setLogs([]);
        return;
      }
      setUnread(false);
      setLogs((data.logs as TradeLog[]) ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your trade log.');
      setUnread(true);
      setLogs([]);
    }
  }, [solo]);

  useEffect(() => {
    load();
    // Chat logs trades into the same local store - re-read when it changes.
    window.addEventListener(TRADES_CHANGED_EVENT, load);
    return () => window.removeEventListener(TRADES_CHANGED_EVENT, load);
  }, [load]);

  // "Log a trade" on a stock's page leads here: open the form with that stock in it, once.
  useEffect(() => {
    const symbol = takeHandOver('trade');
    if (!symbol) return;
    setStartWith(symbol);
    setLogging(true);
  }, []);

  // A ref, not busyId: a second tap before the re-render would still read busyId as empty, and its
  // "Already undone." would replace the first undo's message.
  const undoing = useRef(false);
  const undo = useCallback(
    async ({ id, symbol }: TradeLog) => {
      if (undoing.current) return;
      undoing.current = true;
      setBusyId(id);
      setReversed(null);
      setError(null);
      try {
        // Local rows undo locally - there is no server row to soft-delete.
        if (id.startsWith(LOCAL_TRADE_ID_PREFIX)) {
          const result = undoLocalTradeLog(id);
          if (result.ok) setReversed({ id, symbol, note: result.note });
          else setError(result.error || 'Undo failed.');
          setLogs(loadLocalTradeLogs());
          return;
        }
        const res = await fetch('/api/trades', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          setError(data.error || 'Undo failed.');
          return;
        }
        await load();
        // Migration 115: undo says when it kept a lot the reader changed since, or did not bring back a removed one.
        const note = typeof data.data?.note === 'string' ? data.data.note : undefined;
        setReversed({ id, symbol, note });
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Undo failed.');
      } finally {
        undoing.current = false;
        setBusyId(null);
      }
    },
    [load],
  );

  const orderedLogs = sortedTableRows(logs ?? [], sort, (log, key) => key === 'trade'
    ? `${log.symbol} ${log.side}`
    : Date.parse(log.traded_on ?? log.created_at));

  if (logs === null) return <p role="status" className="text-sub text-ink-3">Loading your trade log...</p>;

  // A saved trade is said while the list holds it, and when the list cannot be read: silence there invites a second entry.
  const listed = logs.some(({ id, status }) => id === logged?.id && status === 'applied');
  const saved = logged && logged.id !== reversed?.id && (listed || unread)
    ? <p role="status" className="text-sub text-positive"><LoggedWords trade={logged} listed={listed} /></p>
    : null;

  if (signedOut) {
    return (
      <section className="terminal-panel space-y-3 rounded-panel p-4 text-sub text-ink-2">
        {saved}
        <p>Sign in to see your trade log. Your recorded trades appear here, newest first, with an undo.</p>
        <Action href="/auth/login">Sign in</Action>
      </section>
    );
  }

  const pending = logs.find(({ id, status }) => id === undoId && status === 'applied');
  // Quiet while the sheet is open: Log trade is then the one gradient on the screen.
  const add = (
    <Action wide quiet={logging} onClick={() => setLogging(true)}>
      <Plus aria-hidden size={ICON.small} strokeWidth={ICON.stroke} />
      Log a trade
    </Action>
  );
  const closeForm = () => {
    setLogging(false);
    setStartWith('');
  };
  return (
    <div className="space-y-3">
      {error && <p role="alert" className="rounded-panel bg-negative-tint p-3 text-sub text-negative-soft">{error}</p>}
      {saved}
      {reversed && (
        <p key={reversed.id} role="status" className="text-sub text-positive">
          <span className="block">Trade undone for {reversed.symbol}.</span>
          {/* A note says what the undo really did (only the trade's shares, a lot kept): no "restored" above it. */}
          {reversed.note ? (
            <span className="block">{reversed.note}</span>
          ) : (
            <span className="block">Your holdings and any saved cash balance have been restored.</span>
          )}
        </p>
      )}
      {logs.length === 0 && !error ? (
        <section className="terminal-panel grid justify-items-center rounded-panel p-[24px] text-center">
          <IconTile icon={BookOpen} />
          <p className="mt-[10px] text-body font-semibold text-ink">No trades logged yet.</p>
          <p className="mt-1 text-sub text-ink-3">
            {demo ? 'Log a buy or a sell to keep your record.' : 'Log a buy here or with Lyra in chat, and it appears here.'}
          </p>
          <div className="mt-[16px] w-full max-w-sm">{add}</div>
        </section>
      ) : add}

      {logs.length > 0 && (
        <div className="overflow-hidden rounded-panel border border-line bg-panel">
          <table className="w-full border-collapse text-sub tabular-nums max-md:block">
            <caption className="sr-only">
              {sort ? `Trade log, sorted by ${sort.key === 'when' ? 'date' : 'ticker'} ${sort.direction}` : 'Trade log, newest trade first'}
            </caption>
            <thead className="max-md:hidden">
              <tr className="text-xs text-ink-3">
                <TableHeading label="When" help="Trade day when recorded, otherwise the time this log was saved." className="px-3 py-2 text-left" sortKey="when" sort={sort} onSort={toggle} />
                <TableHeading label="Trade" help="Open a trade to see its ticker, shares, price and reason." className="px-3 py-2 text-left" sortKey="trade" sort={sort} onSort={toggle} />
                <TableHeading label="Cash" help="Cash in or out in each trade’s currency, kept separate from other currencies." className="px-3 py-2 text-right" />
                <TableHeading label="Status" help="Undone trades stay in the log." className="px-3 py-2 text-right" />
                <TableHeading label="Undo" help="Reverse an applied trade, newest first for each ticker." className="px-3 py-2 text-right" />
              </tr>
            </thead>
            <tbody className="max-md:block">
              {orderedLogs.map((log) => {
                const applied = log.status === 'applied';
                const open = applied && journalId === log.id;
                const currency = currencyOfTrade(log);
                const buying = log.side === 'buy';
                const name = names[log.symbol];
                // A ticker or a price never breaks across lines. Under 375 wide the shares and the price take a line of their
                // own: it runs on below the amount, which is one line, so neither squeezes the other.
                const apart = known(currency);
                const title = (
                  <span className="block font-semibold text-ink max-md:text-body">
                    <span className="whitespace-nowrap">{log.symbol}</span>
                    <span className={apart ? 'max-[374px]:hidden' : undefined}>{' · '}</span>
                    <span className={apart ? 'max-[374px]:block max-[374px]:whitespace-nowrap' : undefined}>
                      {formatShares(Math.abs(log.quantity_delta))} <span className="sr-only">shares</span> at <span className={apart ? 'whitespace-nowrap' : undefined}>{tradeAmount(log.fill_price, currency)}</span>
                    </span>
                  </span>
                );
                const cash = cashLine(log, currency);
                return (
                  <Fragment key={log.id}>
                    <tr className="border-line first:border-t-0 max-md:relative max-md:grid max-md:grid-cols-[auto_minmax(0,1fr)_auto] max-md:items-start max-md:border-t max-md:px-[16px] max-md:pt-[10px] md:border-t">
                      <td className="text-xs text-ink-3 max-md:hidden md:px-3 md:py-2"><span className="block first-letter:uppercase">{tradeDate(log)}</span></td>
                      {/* On a phone the cells hand their parts to the row's own grid: the trade and its cash on one line, then
                          the company and the day, then what happened to the saved cash, each with the row's full width. */}
                      <td className="max-md:contents md:px-3 md:py-2">
                        <div className="flex min-h-11 items-center gap-[12px] max-md:contents md:relative">
                          <span className="flex max-md:col-start-1 max-md:row-span-2 max-md:row-start-1 max-md:mr-[12px]">
                            <TickerLogo symbol={log.symbol} companyName={name} drawn size={36} />
                          </span>
                          {/* The press area is the whole row, not the words: static and transform-none undo the 44px area a touch screen
                              gives every button (globals.css). */}
                          {applied ? (
                            <button
                              type="button"
                              aria-expanded={open}
                              aria-label={`${log.side.toUpperCase()} ${log.symbol} ${formatShares(Math.abs(log.quantity_delta))} shares at ${tradeAmount(log.fill_price, currency)}, ${tradeDate(log)}, reason`}
                              onClick={() => setJournalId(open ? null : log.id)}
                              className="static min-h-0 min-w-0 text-left after:absolute after:inset-0 after:transform-none hover:underline max-md:col-start-2 max-md:row-start-1"
                            >
                              {title}
                            </button>
                          ) : <div className="min-w-0 max-md:col-start-2 max-md:row-start-1">{title}</div>}
                          <span data-company className="min-w-0 break-words text-xs text-ink-3 max-md:col-span-2 max-md:col-start-2 max-md:row-start-2 md:hidden">
                            {name ? `${name} · ` : ''}<span className="whitespace-nowrap">{tradeDay(log)}</span>
                          </span>
                        </div>
                      </td>
                      <td className="text-right font-semibold text-ink max-md:contents max-md:text-body md:px-3 md:py-2">
                        <span data-cash className={`block max-md:col-start-3 max-md:row-start-1 max-md:ml-[8px] ${apart ? 'whitespace-nowrap' : 'max-md:max-w-[45vw]'}`}>
                          {Number.isFinite(log.cash_delta) ? (
                            <>{log.cash_delta < 0 ? '-' : log.cash_delta > 0 ? '+' : ''}<span>{cashAmount(Math.abs(log.cash_delta), currency)}</span></>
                          ) : 'Unavailable'}
                        </span>
                        {cash ? <span className="block text-xs font-normal text-ink-3 max-md:col-span-full max-md:row-start-3 max-md:mt-[8px] max-md:text-left">{cash}</span> : null}
                      </td>
                      <td className="max-md:col-span-2 max-md:col-start-1 max-md:row-start-4 md:px-3 md:py-2 md:text-right">
                        <div className="flex min-h-11 flex-wrap items-center gap-2 md:justify-end">
                          <Tag kind={buying ? 'good' : 'caution'}>{buying ? 'Bought' : 'Sold'}</Tag>
                          <span className={applied ? 'sr-only' : 'text-xs capitalize text-ink-3 max-md:hidden'}>{applied ? 'applied' : 'undone'}</span>
                        </div>
                      </td>
                      <td className="text-right max-md:relative max-md:col-start-3 max-md:row-start-4 max-md:self-center md:px-3 md:py-2">
                        {applied ? (
                          <TextAction label={busyId === log.id ? 'Undoing...' : 'Undo'} disabled={busyId !== null} onClick={() => setUndoId(log.id)} />
                        ) : (
                          <>
                            <span className="text-xs text-ink-3 md:hidden">Undone</span>
                            <span className="text-xs text-ink-dim max-md:hidden">-</span>
                          </>
                        )}
                      </td>
                    </tr>
                    {open && (
                      <tr className="border-line max-md:block">
                        <td className="px-[16px] pb-[12px] max-md:block" colSpan={5}>
                          <TradeJournal trades={[log]} />
                          <p className="mt-[8px] text-xs text-ink-3">Logged {clockTime(log.created_at)}.</p>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <details data-solo-more={demo || undefined} className="text-xs leading-relaxed text-ink-3">
        <summary className="min-h-11 cursor-pointer list-none py-3 [&::-webkit-details-marker]:hidden">
          {demo ? 'Saved on this device. ' : ''}A record only, not a broker. <span className="text-blue-info underline underline-offset-2">How it works</span>
        </summary>
        <div className="space-y-2">
          {demo && <p>Your trade log stays on this device. What you type in chat goes to Lyra&apos;s server.</p>}
          {demo && <p>{SOLO_TRADE_SENT}</p>}
          <p>Tap a trade to record your reason and to see when you logged it.</p>
          <p>Each trade shows the day you gave.<br />With none, it says so, and the days are counted from when you logged it.</p>
          <p>Once 30 and 90 days have passed, your reason shows how far the price moved since that day&apos;s close.</p>
          {!demo && <p>What you log comes off the cash saved in your account.<br />To record a sale, <Link href="/holdings" prefetch={false} className="text-blue-info underline underline-offset-2">change the holding</Link>.</p>}
          <p>Undo restores your position and any saved cash balance.<br />Undo the newest trade for a ticker first.</p>
        </div>
      </details>

      <Sheet open={logging} title="Log a trade" onClose={() => { if (!saving) closeForm(); }}>
        <LogTradeForm
          account={!demo}
          symbol={startWith}
          names={names}
          onBusy={setSaving}
          onLogged={(result) => {
            if (demo) setLogs(loadLocalTradeLogs());
            else void load();
            setLogged(result);
            setReversed(null);
            if (!result.stay) closeForm();
          }}
          onDone={closeForm}
          onOpenLog={() => { closeForm(); void load(); }}
        />
      </Sheet>
      {pending && (
        <ConfirmSheet
          open
          title="Undo this trade?"
          loss={`${pending.side === 'buy' ? 'Bought' : 'Sold'} ${formatShares(Math.abs(pending.quantity_delta))} ${pending.symbol} at ${tradeAmount(pending.fill_price, currencyOfTrade(pending))}${savedDay(pending).kind === 'given' ? ` on ${tradeDay(pending)}` : `, ${tradeDay(pending)}`}.`}
          lines={undoLines(pending)}
          confirmLabel="Undo trade"
          onConfirm={() => { setUndoId(null); void undo(pending); }}
          onClose={() => setUndoId(null)}
        />
      )}
    </div>
  );
}
