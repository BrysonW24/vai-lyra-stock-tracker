'use client';

/**
 * The reader's trade log, read once for a screen that shows it per holding (Portfolio's opened row).
 * Solo, demo and a visitor on Look around read this device's log; an account reads /api/trades, the same rows /trades lists.
 * A failed read is "unavailable", never an empty log shown as the reader's own.
 */
import { useEffect, useState } from 'react';
import { savedDayWords } from '@/components/trades/trade-day';
import { formatNumber, formatSharePrice, formatShares } from '@/lib/format';
import { dayLabel } from '@/lib/local-day';
import { loadLocalTradeLogs, LOCAL_TRADE_ID_PREFIX, TRADES_CHANGED_EVENT } from '@/lib/local-trades';
import { currencyForSymbol } from '@/lib/symbols';

export interface HoldingTrade {
  id: string;
  symbol: string;
  side: string;
  quantity_delta: number;
  fill_price: number;
  status: 'applied' | 'undone';
  created_at: string;
  traded_on?: string | null;
  currency?: string | null;
}

export type TradeLogRead = { state: 'loading' } | { state: 'ready'; logs: HoldingTrade[] } | { state: 'unavailable' };

/** Reads the log when `wanted` (a book with holdings), and again whenever a trade is logged or undone. */
export function useTradeLogs(solo: boolean, wanted: boolean): TradeLogRead {
  const [read, setRead] = useState<TradeLogRead>({ state: 'loading' });
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    const load = async () => {
      if (solo) {
        setRead({ state: 'ready', logs: loadLocalTradeLogs() });
        return;
      }
      try {
        const res = await fetch('/api/trades');
        const data = (await res.json()) as { ok?: boolean; demo?: boolean; logs?: HoldingTrade[] };
        if (!live) return;
        if (data.demo) setRead({ state: 'ready', logs: loadLocalTradeLogs() });
        else if (res.ok && data.ok) setRead({ state: 'ready', logs: data.logs ?? [] });
        else setRead({ state: 'unavailable' });
      } catch {
        if (live) setRead({ state: 'unavailable' });
      }
    };
    void load();
    const reload = () => void load();
    window.addEventListener(TRADES_CHANGED_EVENT, reload);
    return () => {
      live = false;
      window.removeEventListener(TRADES_CHANGED_EVENT, reload);
    };
  }, [solo, wanted]);
  return read;
}

/** A device trade with no saved currency takes its ticker's; an account row with none is from before USD was recorded. */
function currencyOf(trade: HoldingTrade): string {
  return trade.currency ?? (trade.id.startsWith(LOCAL_TRADE_ID_PREFIX) ? currencyForSymbol(trade.symbol) : 'USD');
}

/** What one share was bought or sold at, in the trade's own currency. */
export function tradePrice(trade: HoldingTrade): string {
  const code = currencyOf(trade);
  return /^[A-Z]{3}$/.test(code) ? formatSharePrice(trade.fill_price, code) : `${formatNumber(trade.fill_price, 2)} (currency unknown)`;
}

/** "Bought 10 at US$100.00", the price in the trade's own currency. */
export function tradeWords(trade: HoldingTrade): string {
  return `${trade.side === 'sell' ? 'Sold' : 'Bought'} ${formatShares(Math.abs(trade.quantity_delta))} at ${tradePrice(trade)}`;
}

/** The trade day the reader gave, "logged Tue 8 Dec" where it may have been filled in, or "day not given". */
export const tradeDay = (trade: HoldingTrade): string => savedDayWords(trade, dayLabel);

/** "1 logged", "3 logged, 1 undone", or "None logged". */
export function tradeCountWords(trades: HoldingTrade[]): string {
  const undone = trades.filter((trade) => trade.status === 'undone').length;
  const logged = trades.length - undone;
  if (!trades.length) return 'None logged';
  return undone ? `${logged} logged, ${undone} undone` : `${logged} logged`;
}
