'use client';

import { useCallback, useEffect, useState } from 'react';
import { formatCurrency } from '@/lib/format';
import { TradeJournal } from '@/components/trades/TradeJournal';
import { SOLO_TRADE_SENT } from '@/lib/solo-trade-words';
import {
  loadLocalTradeLogs,
  undoLocalTradeLog,
  LOCAL_TRADE_ID_PREFIX,
  TRADES_CHANGED_EVENT,
} from '@/lib/local-trades';

/** A stored code that is not three capital letters (an empty string, say) would make Intl throw and blank the log: it reads as USD, as rows from before the column did. */
export const tradeCurrency = (stored: string | null | undefined): string => (stored && /^[A-Z]{3}$/.test(stored) ? stored : 'USD');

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
  /** What the trade was priced in. Null on rows from before migration 027, which were USD. */
  currency?: string | null;
}

/**
 * Persistent trade-log surface. The chat confirm-to-act flow logs buys and offers an inline undo,
 * but that lived only in the ephemeral chat bubble - once chat closed, a logged trade had no
 * reversal path. This reads user_trade_logs (RLS-scoped) newest-first and offers a durable Undo
 * per applied row, calling DELETE /api/trades (undo is reverse-chronological per symbol).
 */
export function TradeLogView() {
  const [logs, setLogs] = useState<TradeLog[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [demo, setDemo] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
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
  }, []);

  useEffect(() => {
    load();
    // Chat logs trades into the same local store - re-read when it changes.
    window.addEventListener(TRADES_CHANGED_EVENT, load);
    return () => window.removeEventListener(TRADES_CHANGED_EVENT, load);
  }, [load]);

  const undo = useCallback(
    async (id: string) => {
      setBusyId(id);
      setError(null);
      try {
        // Local rows undo locally - there is no server row to soft-delete.
        if (id.startsWith(LOCAL_TRADE_ID_PREFIX)) {
          const result = undoLocalTradeLog(id);
          if (!result.ok) setError(result.error || 'Undo failed.');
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

  if (logs === null) {
    return <p className="text-[11px] text-ink-3">Loading your trade log...</p>;
  }

  return (
    <div className="space-y-2">
      {error && (
        <div className="rounded-cell border border-negative/40 bg-negative/10 px-2.5 py-1.5 text-[11px] text-negative-soft">{error}</div>
      )}

      {demo && (
        <div className="rounded-cell border border-accent-border/60 bg-accent-tint/60 px-2.5 py-1.5 text-[11px] text-accent">
          Solo mode - your trade log is saved on this device; there is no account. {SOLO_TRADE_SENT}
        </div>
      )}

      {logs.length === 0 && !error && (
        <p className="text-[11px] text-ink-3">
          No trades logged yet. Tell Lyra in chat, e.g. &ldquo;I bought $5,000 of NVDA&rdquo;, and it appears here with an undo.
        </p>
      )}

      {logs.length > 0 && (
        <div className="overflow-hidden rounded-cell border border-line/70">
          {/* Under 768px each trade is a card: same cells, no second copy. */}
          <table className="w-full border-collapse text-[11px] tabular-nums max-md:block">
            <thead className="max-md:hidden">
              <tr className="bg-line/30 text-[9px] uppercase tracking-[0.12em] text-ink-3">
                <th className="px-2.5 py-1.5 text-left font-medium">When</th>
                <th className="px-2.5 py-1.5 text-left font-medium">Trade</th>
                <th className="px-2.5 py-1.5 text-right font-medium">Cash out</th>
                <th className="px-2.5 py-1.5 text-right font-medium">Fill</th>
                <th className="px-2.5 py-1.5 text-right font-medium">Status</th>
                <th className="px-2.5 py-1.5 text-right font-medium">Undo</th>
              </tr>
            </thead>
            <tbody className="max-md:block">
              {logs.map((log) => {
                const when = new Date(log.created_at);
                const applied = log.status === 'applied';
                return (
                  <tr key={log.id} className="border-t border-line/70 max-md:flex max-md:flex-wrap max-md:items-center max-md:gap-x-3 max-md:gap-y-1 max-md:px-3 max-md:py-2">
                    <td className="px-2.5 py-1.5 align-top text-ink-3 max-md:order-3 max-md:basis-full max-md:p-0">
                      {when.toLocaleDateString(undefined, { day: '2-digit', month: 'short' })}{' '}
                      {when.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
                    </td>
                    <td className="px-2.5 py-1.5 align-top max-md:order-1 max-md:p-0">
                      <span className="font-mono font-semibold text-ink">{log.side.toUpperCase()} {log.symbol}</span>
                      <span className="ml-1 text-ink-dim">
                        {Math.round(log.quantity_delta * 100) / 100} sh
                      </span>
                    </td>
                    <td className="px-2.5 py-1.5 text-right align-top font-mono text-ink-2 max-md:order-4 max-md:p-0 max-md:before:text-ink-dim max-md:before:content-['Cash_out_']">{formatCurrency(log.notional_value, tradeCurrency(log.currency))}</td>
                    <td className="px-2.5 py-1.5 text-right align-top font-mono text-ink-3 max-md:order-4 max-md:p-0 max-md:before:text-ink-dim max-md:before:content-['Fill_']">{formatCurrency(log.fill_price, tradeCurrency(log.currency))}</td>
                    <td className="px-2.5 py-1.5 text-right align-top max-md:order-2 max-md:ml-auto max-md:p-0">
                      <span className={applied ? 'text-positive' : 'text-ink-dim line-through'}>{applied ? 'applied' : 'undone'}</span>
                    </td>
                    <td className="px-2.5 py-1.5 text-right align-top max-md:order-4 max-md:ml-auto max-md:p-0">
                      {applied ? (
                        <button
                          type="button"
                          onClick={() => undo(log.id)}
                          disabled={busyId === log.id}
                          className="rounded-cell border border-line-strong px-2 py-0.5 text-[10px] text-ink-2 transition hover:border-line-hair hover:text-ink disabled:opacity-40 max-md:min-h-[44px] max-md:min-w-[64px]"
                        >
                          {busyId === log.id ? '...' : 'Undo'}
                        </button>
                      ) : (
                        <span className="text-[10px] text-ink-dim/60">-</span>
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

      <p className="text-[10px] text-ink-dim">
        {demo
          ? 'Undo restores the device-local holdings change and any saved Solo cash balance.'
          : 'Undo restores cash and your position.'}{' '}
        Trades must be undone in reverse order per symbol. Research and tracking only - not a brokerage.
      </p>
    </div>
  );
}
