'use client';

import { useState, type ReactNode } from 'react';
import { BarChart3, Bot, History, Plus } from 'lucide-react';
import { Action, EmptyState, HeadlineFigure, ICON, KeyValueLine, ListCard } from '@/components/ScreenKit';
import { OpeningRow } from '@/components/ScreenKitForms';
import { TickerLogo } from '@/components/TickerLogo';
import { moneyNamed } from '@/lib/money-named';
import { MIN_SAMPLE_FOR_CONFIDENCE } from '@/lib/track-record';
import { PaperAccountCharts } from './PaperAccountCharts';
import type { Account } from './paper-bot-types';

interface PaperAccountPanelProps {
  account: Account | null;
  loading?: boolean;
  closing: string | null;
  onClosePosition: (symbol: string) => void;
  onPropose?: () => void;
  children?: ReactNode;
}

/** "+$1,234", "-$12.34": the sign goes before the dollar sign. */
export function signedMoney(value: number, digits = 0): string {
  const text = Math.abs(value).toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const rounded = Number(Math.abs(value).toFixed(digits));
  return `${rounded === 0 ? '' : value < 0 ? '-' : '+'}$${text}`;
}

/** A share's price in the currency it trades in. An account that does not name one is all in dollars. */
export const sharePrice = (price: number, currency: string | null | undefined) => (currency === undefined ? `$${price}` : moneyNamed(price, currency));

/** "24 Dec" from a trading day. */
const dayMonth = (session: string) => new Date(`${session}T00:00:00Z`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export const cashText = (amount: number) => '$' + amount.toLocaleString('en-US', { maximumFractionDigits: 0 });

/** True once the account has an open position or a closed trade: until then the page is its empty state. */
export const hasPaperTrades = (account: Account | null) => !!account && (account.openPositions > 0 || account.closedTrades > 0);

export function PaperAccountPanel({ account, closing, loading, onClosePosition, onPropose, children }: PaperAccountPanelProps) {
  const [confirm, setConfirm] = useState<string | null>(null);
  const hasTrades = hasPaperTrades(account);
  const missing = account?.positions.some(p => p.priceMissing);
  const left = account?.notCounted;
  const gain = account ? account.equity - account.startingEquity : 0;
  const pct = account && account.startingEquity > 0 ? ` (${gain > 0 ? '+' : ''}${(gain / account.startingEquity * 100).toFixed(1)}%)` : '';
  const propose = <Action wide onClick={onPropose}><Plus aria-hidden size={ICON.small} strokeWidth={ICON.stroke} />Propose a paper trade</Action>;
  return <>
    {/* As drawn, the figure sits on the page and not in a card. The page's title says it is practice
        money. While the account is read there is no figure yet: three dots, never a dash that could
        read as a value. */}
    <div className="px-1">
      <HeadlineFigure label="Paper account" value={account ? cashText(account.equity) : '...'}
        note={!account ? loading ? 'Reading your practice account…' : 'Could not read the practice account. Retrying…'
          : left ? `${left.join(', ')} not counted: no exchange rate right now.` : missing ? 'A price is missing. That position is valued at entry.' : hasTrades ? undefined : 'Pretend money to practise with.'}
        tone={gain < 0 ? 'down' : gain > 0 ? 'up' : 'flat'}
        change={hasTrades && !missing && !left ? `${signedMoney(gain)}${pct} since you started` : undefined} />
    </div>
    {account && !hasTrades ? (
      <section className="terminal-panel rounded-panel">
        <EmptyState icon={Bot} group="practice" line="No paper trades yet." second="Propose one and approve it yourself." action={propose} />
      </section>
    ) : propose}
    {account && hasTrades && <dl className="terminal-panel grid grid-cols-3 gap-1 rounded-panel p-4">
      {[['Cash free',cashText(account.equity-account.marketValue)],['In positions',cashText(account.marketValue)],['Open',account.openPositions]].map(([key,value]) =>
        <div key={key}><dt className="text-xs text-ink-3">{key}</dt><dd className="break-words text-body font-semibold tabular-nums">{value}</dd></div>)}
    </dl>}
    {account && account.positions.length > 0 && <ListCard title="Open positions">
      {account.positions.map(p => <li key={p.symbol} className="border-b border-line last:border-0">
        <details>
          <summary className="flex min-h-[56px] cursor-pointer list-none items-center gap-3 py-3 [&::-webkit-details-marker]:hidden">
            <TickerLogo symbol={p.symbol} size={34} />
            <span className="flex-1"><strong>{p.symbol}</strong><span className="block text-sub text-ink-3">{p.quantity} at {sharePrice(p.avgEntryPrice, p.currency)}</span></span>
            <span className="text-right tabular-nums">{p.priceMissing ? 'No price yet' : p.notCounted ? 'Not counted' : <><b>{cashText(p.marketValue)}</b>
              <span className={`block text-sub ${p.unrealisedPnl < 0 ? 'text-negative' : 'text-positive'}`}>{p.unrealisedPnlPct > 0 ? '+' : ''}{p.unrealisedPnlPct}%</span></>}</span>
          </summary>
          <div className="space-y-2 pb-3 text-sub">
            {!p.priceMissing && <p>Last price {sharePrice(p.currentPrice, p.currency)}{!p.notCounted && ` · ${signedMoney(p.unrealisedPnl, 2)} unrealised`}</p>}
            {confirm === p.symbol ? <>
              <p>Close the entire {p.symbol} paper position?</p>
              <Action block quiet disabled={!!closing} onClick={() => { onClosePosition(p.symbol); setConfirm(null); }}>Confirm paper close</Action>
              <Action block quiet onClick={() => setConfirm(null)}>Cancel</Action>
            </> : <Action block quiet disabled={!!closing} onClick={() => setConfirm(p.symbol)}>Close {p.symbol} on paper</Action>}
          </div>
        </details>
      </li>)}
    </ListCard>}
    {/* Drawn only once there are trades: before that there is nothing to chart, close or alert on. */}
    {account && hasTrades && <ListCard label="Practice details">
      <>
        <OpeningRow name="Account over time" icon={BarChart3} group="practice">
          <p>{account.fillCount} fills · {account.dataSource === 'persisted' ? 'Saved' : 'Session only'}</p>
          <KeyValueLine label="Invested" value={cashText(account.totalInvested)} />
          <KeyValueLine label="Unrealised" value={missing ? 'Price missing' : signedMoney(account.unrealisedPnl, 2)} />
          {account.audRate && <KeyValueLine label="A$1 counted as" value={`US$${account.audRate.rate.toFixed(4)}, ${dayMonth(account.audRate.session)}`} />}
          <PaperAccountCharts positions={account.positions.filter(p => !p.notCounted)} totalMarketValue={account.marketValue} equityCurve={account.equityCurve} startingEquity={account.startingEquity} />
        </OpeningRow>
        {/* The same minimum as the track record: a rate, averages or expectancy from a handful of
            closed trades would read as a result (2 wins of 2 is not 100%). Realised is a sum, not a rate. */}
        <OpeningRow name="Closed trades" icon={History} second={!account.closedTrades ? 'None yet'
          : account.closedTrades >= MIN_SAMPLE_FOR_CONFIDENCE ? `${account.closedTrades} closed · ${account.winRate}% won` : `${account.closedTrades} closed · too few to read yet`}>
          <KeyValueLine label="Realised" value={signedMoney(account.realisedPnl, 2)} />
          {account.closedTrades > 0 && account.closedTrades < MIN_SAMPLE_FOR_CONFIDENCE &&
            <p className="text-sub text-ink-3">Lyra shows a win rate, averages and expectancy after {MIN_SAMPLE_FOR_CONFIDENCE} closed trades.</p>}
          {account.closedTrades >= MIN_SAMPLE_FOR_CONFIDENCE && <>
            <KeyValueLine label="Average win" value={signedMoney(account.avgWin, 2)} />
            <KeyValueLine label="Average loss" value={signedMoney(account.avgLoss, 2)} />
            <KeyValueLine label="Expectancy" value={signedMoney(account.expectancy, 2)} />
          </>}
        </OpeningRow>
      </>
      {children}
    </ListCard>}
  </>;
}
