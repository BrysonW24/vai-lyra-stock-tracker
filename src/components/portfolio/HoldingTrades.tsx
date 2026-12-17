'use client';

/**
 * The Trades row of an opened holding: how many trades the reader logged in it, opening in place to
 * those trades, newest first. Undo stays on /trades, which undoes the newest trade for a ticker first.
 */
import Link from 'next/link';
import { History } from 'lucide-react';
import { KeyValueLine } from '@/components/ScreenKit';
import { OpeningRow } from '@/components/ScreenKitForms';
import { tradeCountWords, tradeDay, tradeWords, type TradeLogRead } from '@/components/trades/useTradeLogs';

export function HoldingTrades({ symbol, read }: { symbol: string; read: TradeLogRead }) {
  const trades = read.state === 'ready' ? read.logs.filter((trade) => trade.symbol === symbol) : [];
  const second = read.state === 'loading' ? 'Reading your trade log' : read.state === 'unavailable' ? 'Trade log unavailable' : tradeCountWords(trades);
  return (
    <ul data-holding-trades={symbol}>
      <OpeningRow name="Trades" second={second} icon={History} chevron="right">
        {read.state === 'unavailable' ? (
          <p>Lyra could not read your trade log just now.</p>
        ) : read.state === 'loading' ? (
          <p>Reading your trade log.</p>
        ) : trades.length === 0 ? (
          <p>No trades logged in {symbol} yet.</p>
        ) : (
          <div className="grid gap-[6px]">
            {trades.map((trade) => (
              <div key={trade.id} className={trade.status === 'undone' ? 'text-ink-3' : undefined}>
                <KeyValueLine label={tradeDay(trade)} value={`${tradeWords(trade)}${trade.status === 'undone' ? ', undone' : ''}`} />
              </div>
            ))}
          </div>
        )}
        <Link href="/trades" className="mt-2 inline-flex min-h-11 items-center text-blue-info underline underline-offset-2">
          Trade log
        </Link>
      </OpeningRow>
    </ul>
  );
}
