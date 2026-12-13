'use client';

import { currencyForSymbol } from '@/lib/symbols';
import { dayLabel } from '@/lib/local-day';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { formatCurrency, formatNumber, formatShares } from '@/lib/format';
import { LogTradeForm } from '@/components/trades/LogTradeForm';
import { TradeJournal } from '@/components/trades/TradeJournal';
import { SOLO_TRADE_SENT } from '@/lib/solo-trade-words';
import { sortedTableRows, TableHeading, useTableSort } from '@/components/tables/heading';
import {
  loadLocalTradeLogs,
  undoLocalTradeLog,
  LOCAL_TRADE_ID_PREFIX,
  TRADES_CHANGED_EVENT,
} from '@/lib/local-trades';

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
  /** The day the reader said they bought (YYYY-MM-DD), when it was not the day it was logged. */
  traded_on?: string;
  /** A brokerage fee the reader typed; already inside cash_delta. */
  fee?: number;
  /** What the trade was priced in. Null on rows from before migration 027, which were USD. */
  currency?: string | null;
}

/** A device trade with no saved currency takes its ticker's; an account row with none is from before USD was recorded. */
function currencyOfTrade(log: TradeLog): string {
  return log.currency ?? (log.id.startsWith(LOCAL_TRADE_ID_PREFIX) ? currencyForSymbol(log.symbol) : 'USD');
}

function tradeAmount(amount: number, code: string): string {
  return /^[A-Za-z]{3}$/.test(code)
    ? formatCurrency(amount, code)
    : `${formatNumber(amount, 2)} (currency unknown)`;
}

/**
 * Persistent trade-log surface. The chat confirm-to-act flow logs buys and offers an inline undo,
 * but that lived only in the ephemeral chat bubble - once chat closed, a logged trade had no
 * reversal path. This reads user_trade_logs (RLS-scoped) newest-first and offers a durable Undo
 * per applied row, calling DELETE /api/trades (undo is reverse-chronological per symbol).
 */
export function TradeLogView({ solo = false }: { solo?: boolean }) {
  const { sort, toggle } = useTableSort<'when' | 'trade'>();
  const [logs, setLogs] = useState<TradeLog[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [demo, setDemo] = useState(false);
  const [reversed, setReversed] = useState<Pick<TradeLog, 'id' | 'symbol'> | null>(null);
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
        setLogs([]);
        return;
      }
      if (!res.ok || !data.ok) {
        setError(data.error || 'Could not load your trade log.');
        setLogs([]);
        return;
      }
      setLogs((data.logs as TradeLog[]) ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your trade log.');
      setLogs([]);
    }
  }, [solo]);

  useEffect(() => {
    load();
    // Chat logs trades into the same local store - re-read when it changes.
    window.addEventListener(TRADES_CHANGED_EVENT, load);
    return () => window.removeEventListener(TRADES_CHANGED_EVENT, load);
  }, [load]);

  const undo = useCallback(
    async ({ id, symbol }: TradeLog) => {
      setBusyId(id);
      setReversed(null);
      setError(null);
      try {
        // Local rows undo locally - there is no server row to soft-delete.
        if (id.startsWith(LOCAL_TRADE_ID_PREFIX)) {
          const result = undoLocalTradeLog(id);
          if (result.ok) setReversed({ id, symbol });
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
        if (!res.ok || !data.ok) setError(data.error || 'Undo failed.');
        await load();
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Undo failed.');
      } finally {
        setBusyId(null);
      }
    },
    [load],
  );

  const orderedLogs = sortedTableRows(logs ?? [], sort, (log, key) => key === 'trade'
    ? `${log.symbol} ${log.side}`
    : Date.parse(log.traded_on ?? log.created_at));

  if (logs === null) {
    return <p className="text-[11px] max-md:text-xs text-ink-3">Loading your trade log...</p>;
  }

  return (
    <div className="space-y-2">
      {error && (
        <div role="alert" className="rounded-cell border border-negative/40 bg-negative/10 px-2.5 py-1.5 text-[11px] max-md:text-xs text-negative-soft">{error}</div>
      )}

      {demo && (
        <div className="rounded-cell border border-accent-border/60 bg-accent-tint/60 px-2.5 py-1.5 text-[11px] max-md:text-xs text-accent">
          <p>Your trade log stays on this device. What you type in chat goes to Lyra&apos;s server.</p>
          <details className="mt-1" data-solo-more>
            <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold underline underline-offset-2">More</summary>
            <p className="mt-1 text-ink-2">{SOLO_TRADE_SENT}</p>
          </details>
        </div>
      )}

      {demo && (
        <>
          <LogTradeForm
            onLogged={() => {
              setLogs(loadLocalTradeLogs());
              setReversed(null);
            }}
            isTradeUndone={(id) => logs.some((log) => log.id === id && log.status === 'undone')}
          />
          <div role="status">
            {reversed && (
              <p key={reversed.id} className="text-xs text-positive">
                Trade undone for {reversed.symbol}. Your holdings and any saved cash balance have been restored.
              </p>
            )}
          </div>
        </>
      )}

      {signedOut && (
        <div className="rounded-cell border border-line bg-panel px-3 py-2.5 text-[12px] leading-relaxed text-ink-2">
          <p>
            Sign in to see your trade log. Once you are signed in, every buy or sell you log - from your portfolio or by telling Lyra in chat - is listed here, newest first, with an undo.
          </p>
          <Link
            href="/auth/login"
            className="mt-2 inline-flex min-h-[44px] items-center rounded-cell border border-accent/50 bg-accent/10 px-3 text-[13px] font-semibold text-ink-title hover:bg-accent/20"
          >
            Sign in
          </Link>
        </div>
      )}

      {logs.length === 0 && !error && !signedOut && (
        <p className="text-[11px] max-md:text-xs text-ink-3">
          No trades logged yet. {demo ? 'Use the form above, or tell' : 'Tell'} Lyra in chat, e.g. &ldquo;I bought $5,000 of NVDA&rdquo;, and it appears here with an undo.
        </p>
      )}

      {logs.length > 0 && (
        <div className="overflow-hidden rounded-cell border border-line">
          {/* Under 768px each trade is a card: same cells, no second copy. */}
          <table className="w-full border-collapse text-xs tabular-nums max-md:block">
            <caption className="sr-only">
              {sort ? `Trade log, sorted by ${sort.key === 'when' ? 'date' : 'ticker'} ${sort.direction}` : 'Trade log, newest trade first'}
            </caption>
            <thead className="max-md:hidden">
              <tr className="bg-line/30 text-xs uppercase tracking-[0.12em] text-ink-3">
                <TableHeading label="When" help="Trade day when recorded; otherwise the time this log was saved. Newest first until you sort." className="px-2.5 py-1.5 text-left font-medium" sortKey="when" sort={sort} onSort={toggle} />
                <TableHeading label="Trade" help="Buy or sell, ticker symbol and share quantity." className="px-2.5 py-1.5 text-left font-medium" sortKey="trade" sort={sort} onSort={toggle} />
                <TableHeading label="Cash out" help="Absolute cash movement in the trade currency; mixed currencies are not sorted together." className="px-2.5 py-1.5 text-right font-medium" />
                <TableHeading label="Fill" help="Price per share in the trade currency; mixed currencies are not sorted together." className="px-2.5 py-1.5 text-right font-medium" />
                <TableHeading label="Status" help="Applied or undone; a reversed trade stays in the log." className="px-2.5 py-1.5 text-right font-medium" />
                <TableHeading label="Undo" help="Reverse an applied trade, newest first for each ticker." className="px-2.5 py-1.5 text-right font-medium" />
              </tr>
            </thead>
            <tbody className="max-md:block">
              {orderedLogs.map((log) => {
                const when = new Date(log.created_at);
                const applied = log.status === 'applied';
                return (
                  <tr key={log.id} className="border-t border-line max-md:flex max-md:flex-wrap max-md:items-center max-md:gap-x-3 max-md:gap-y-1 max-md:px-3 max-md:py-2">
                    <td className="px-2.5 py-1.5 align-top text-ink-3 max-md:order-3 max-md:basis-full max-md:p-0">
                      {log.traded_on ? (
                        dayLabel(log.traded_on)
                      ) : (
                        <>
                          {when.toLocaleDateString(undefined, { day: '2-digit', month: 'short' })}{' '}
                          {when.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
                        </>
                      )}
                    </td>
                    <td className="px-2.5 py-1.5 align-top max-md:order-1 max-md:p-0">
                      <span className="font-mono font-semibold text-ink">{log.side.toUpperCase()} {log.symbol}</span>
                      <span className="ml-1 text-ink-dim">
                        {formatShares(log.quantity_delta)} sh
                      </span>
                    </td>
                    <td className="px-2.5 py-1.5 text-right align-top font-mono text-ink-2 max-md:order-4 max-md:p-0 max-md:before:text-ink-dim max-md:before:content-['Cash_out_']">{tradeAmount(Math.abs(log.cash_delta), currencyOfTrade(log))}</td>
                    <td className="px-2.5 py-1.5 text-right align-top font-mono text-ink-3 max-md:order-4 max-md:p-0 max-md:before:text-ink-dim max-md:before:content-['Fill_']">{tradeAmount(log.fill_price, currencyOfTrade(log))}</td>
                    <td className="px-2.5 py-1.5 text-right align-top max-md:order-2 max-md:ml-auto max-md:p-0">
                      <span className={applied ? 'text-positive' : 'text-ink-dim line-through'}>{applied ? 'applied' : 'undone'}</span>
                    </td>
                    <td className="px-2.5 py-1.5 text-right align-top max-md:order-4 max-md:ml-auto max-md:p-0">
                      {applied ? (
                        <button
                          type="button"
                          onClick={() => undo(log)}
                          disabled={busyId === log.id}
                          className="rounded-cell border border-line-strong px-2 py-0.5 text-xs text-ink-2 transition hover:border-line-hair hover:text-ink disabled:opacity-40 max-md:min-h-[44px] max-md:min-w-[64px]"
                        >
                          {busyId === log.id ? '...' : 'Undo'}
                        </button>
                      ) : (
                        <span className="text-xs text-ink-dim">-</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {logs.some((log) => log.status === 'applied') && <TradeJournal trades={logs.filter((log) => log.status === 'applied')} />}

      <p className="text-[10px] max-md:text-xs text-ink-dim">
        {demo
          ? 'Undo restores the device-local holdings change and any saved Solo cash balance.'
          : 'Undo restores cash and your position.'}{' '}
        Trades must be undone in reverse order per symbol. Research and tracking only - not a brokerage.
      </p>
    </div>
  );
}
