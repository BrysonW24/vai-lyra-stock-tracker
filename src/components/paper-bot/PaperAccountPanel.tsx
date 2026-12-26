'use client';

import { useState, type ReactNode } from 'react';
import { BarChart3, ChevronRight, History, Plus, TrendingUp } from 'lucide-react';
import { Action, EmptyState, HeadlineFigure, ICON, KeyValueLine, ListCard } from '@/components/ScreenKit';
import { OpeningRow } from '@/components/ScreenKitForms';
import { WhereItSits } from '@/components/practice/WhereItSits';
import { TickerLogo } from '@/components/TickerLogo';
import { CurrencyNotSet } from '@/components/CurrencyNotSet';
import { DEFAULT_PAPER_STARTING_CASH } from '@/lib/edge/costs';
import { markSourceWords, rateSourceWords } from '@/lib/mark-price';
import { moneyNamed, wholeMoneyNamed } from '@/lib/money-named';
import { MIN_SAMPLE_FOR_CONFIDENCE } from '@/lib/track-record';
import { beforeCurrencyCostWords, closedBeforeCurrencyCostWords } from '@/lib/trading/currency-cost-words';
import { SPLITS_UNREAD_HELD, whyNoTotal } from '@/lib/trading/no-total-words';
import { PaperAccountCharts } from './PaperAccountCharts';
import type { Account } from './paper-bot-types';

interface PaperAccountPanelProps {
  account: Account | null;
  loading?: boolean;
  /** The last read of the account failed, so what is shown is an earlier reading. */
  stale?: boolean;
  closing: string | null;
  onClosePosition: (symbol: string) => void;
  onPropose?: () => void;
  children?: ReactNode;
}

/** "+$1,234", "-A$12.34": the sign goes before the currency's. An account that does not name one is plain dollars. */
export function signedMoney(value: number, digits = 0, currency?: string): string {
  const size = Math.abs(value);
  const rounded = Number(size.toFixed(digits));
  const text = currency !== undefined ? (digits ? moneyNamed(size, currency) : wholeMoneyNamed(size, currency))
    : `$${size.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
  return `${rounded === 0 ? '' : value < 0 ? '-' : '+'}${text}`;
}

/** A share's price in the currency it trades in. An account that does not name one is all in dollars. */
export const sharePrice = (price: number, currency: string | null | undefined) => (currency === undefined ? `$${price}` : moneyNamed(price, currency));

/** "24 Dec" from a trading day. */
const dayMonth = (session: string) => new Date(`${session}T00:00:00Z`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export const cashText = (amount: number, currency?: string) => currency !== undefined ? wholeMoneyNamed(amount, currency) : '$' + amount.toLocaleString('en-US', { maximumFractionDigits: 0 });

/** True once the account has an open position or a closed trade: until then the page is its empty state. */
export const hasPaperTrades = (account: Account | null) => !!account && (account.openPositions > 0 || account.closedTrades > 0);

export function PaperAccountPanel({ account, closing, loading, stale, onClosePosition, onPropose, children }: PaperAccountPanelProps) {
  const [confirm, setConfirm] = useState<string | null>(null);
  const hasTrades = hasPaperTrades(account);
  const missing = account?.positions.some(p => p.priceMissing);
  const splitsUnread = account?.positions.some(p => p.splitsUnread);
  // Where the prices and the rate are from, and their day: on the page with the figures, not behind a press.
  const prices = account?.positions.some(p => !p.priceMissing) ? markSourceWords(account.priceSessions ?? []) : null;
  const left = account?.notCounted;
  const cash = (amount: number) => cashText(amount, account?.currency);
  // To the cent, as drawn: a first trade moves the account by its fee alone.
  const worth = account ? (account.currency !== undefined ? moneyNamed(account.equity, account.currency) : `$${account.equity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`) : '...';
  const signed = (amount: number, digits = 0) => signedMoney(amount, digits, account?.currency);
  // Under the minimum the count is said and no rate. A reply from before the counts were kept still gives the wins
  // exactly, as its rate is made of fewer than 20 trades; it gives no count of losses, so no average loss is shown.
  const few = !!account && account.closedTrades > 0 && account.closedTrades < MIN_SAMPLE_FOR_CONFIDENCE;
  const won = account ? account.wins ?? Math.round((account.closedTrades * account.winRate) / 100) : 0;
  const gain = account ? account.equity - account.startingEquity : 0;
  const propose = <Action wide onClick={onPropose}><Plus aria-hidden size={ICON.small} strokeWidth={ICON.stroke} />Propose a practice trade</Action>;
  // There is no account to show yet: saved cash can't be counted without its currency, so that is asked for first.
  if (account?.needsCurrency) return <CurrencyNotSet leftOut="Lyra needs your currency before it can open your practice account." />;
  return <>
    {/* As drawn (practice-account-orders-v3.html), the figure sits on the page and not in a card. The tag above it says
        it is pretend money. While the account is read there is no figure yet: three dots, never a dash that could
        read as a value. */}
    <div className="px-1">
      <HeadlineFigure label="Worth" value={left ? 'No total' : worth}
        note={!account ? loading ? 'Reading your practice account…' : 'Could not read the practice account. Retrying…'
          : left ? `Lyra ${whyNoTotal(account)} right now, so nothing is added up.` : splitsUnread ? SPLITS_UNREAD_HELD : missing ? 'A price is missing. That position is valued at entry.' : hasTrades ? undefined : 'Nothing bought yet'}
        tone={left ? 'flat' : gain < 0 ? 'down' : gain > 0 ? 'up' : 'flat'}
        change={hasTrades && !missing && !left ? `${signed(gain, 2)} since you started` : undefined} />
      {/* Not the reader's own cash, so the page says why it starts there. An account opened with exactly this much of their own reads the same rule, which is still true. */}
      {account?.dataSource === 'persisted' && account.currency === 'USD' && account.startingEquity === DEFAULT_PAPER_STARTING_CASH ? (
        <p data-opening-cash className="text-small text-ink-3">{`A practice account starts at ${cash(DEFAULT_PAPER_STARTING_CASH)} when you have no cash saved, or less than the smallest pretend trade.`}</p>
      ) : null}
    </div>
    {prices || account?.rates?.length ? <div data-practice-source className="px-[4px] text-xs text-ink-3">
      {prices ? <p>{prices}</p> : null}
      {rateSourceWords(account?.rates).map(line => <p key={line}>{line}</p>)}
    </div> : null}
    {account && stale && <p role="status" className="px-1 text-sub text-ink-3">Lyra could not read your practice account just now, so these figures are from the last reading and a trade you just made or closed may not show yet.</p>}
    {account && hasTrades && !left && <WhereItSits free={account.equity - account.marketValue} shares={account.marketValue} money={cash} />}
    {account && !hasTrades ? (
      <section className="terminal-panel rounded-panel">
        <EmptyState icon={TrendingUp} group="practice" line="No pretend trades yet" action={propose} />
      </section>
    ) : propose}
    {account && account.positions.length > 0 && <ListCard title="Open positions">
      {account.positions.map(p => <li key={p.symbol} className="border-b border-line last:border-0">
        <details className="group">
          <summary className="flex min-h-[56px] cursor-pointer list-none items-center gap-3 py-3 [&::-webkit-details-marker]:hidden">
            <TickerLogo symbol={p.symbol} size={34} />
            <span className="flex-1"><strong>{p.symbol}</strong><span className="block text-sub text-ink-3">{p.quantity} {p.quantity === 1 ? 'share' : 'shares'}</span></span>
            <span className="text-right tabular-nums">{p.splitsUnread ? 'Not known' : p.priceMissing ? 'No price yet' : <><b>{p.notCounted ? wholeMoneyNamed(p.marketValue, p.currency) : cash(p.marketValue)}</b>
              <span className={`block text-sub ${p.unrealisedPnl < 0 ? 'text-negative' : 'text-positive'}`}>{p.unrealisedPnlPct > 0 ? '+' : ''}{p.unrealisedPnlPct}%</span></>}</span>
            <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3 group-open:rotate-90" />
          </summary>
          <div className="space-y-2 pb-3 text-sub">
            <p>Bought at {sharePrice(p.avgEntryPrice, p.currency)}</p>
            {!p.priceMissing && <p>Last price {sharePrice(p.currentPrice, p.currency)}{` · ${p.notCounted ? signedMoney(p.unrealisedPnl, 2, p.currency ?? 'unknown') : signed(p.unrealisedPnl, 2)} unrealised`}</p>}
            {p.beforeCurrencyCost && <p className="text-ink-3">{beforeCurrencyCostWords(p.beforeCurrencyCost)}</p>}
            {confirm === p.symbol ? <>
              <p>Close the entire {p.symbol} practice position?</p>
              {p.saleCurrencyCost ? <p>Currency cost about {sharePrice(p.saleCurrencyCost, p.currency)}.</p> : p.beforeCurrencyCost && <p>This sale adds no currency cost.</p>}
              <Action block quiet disabled={!!closing} onClick={() => { onClosePosition(p.symbol); setConfirm(null); }}>Confirm practice close</Action>
              <Action block quiet onClick={() => setConfirm(null)}>Cancel</Action>
            </> : <Action block quiet disabled={!!closing} onClick={() => setConfirm(p.symbol)}>Close practice trade in {p.symbol}</Action>}
          </div>
        </details>
      </li>)}
    </ListCard>}
    {/* Drawn only once there are trades: before that there is nothing to chart, close or alert on. */}
    {account && hasTrades && <ListCard label="Practice details">
      <>
        <OpeningRow name="Account over time" icon={BarChart3} group="practice">
          <p>{account.fillCount} fills · {account.dataSource === 'persisted' ? 'Saved' : 'Session only'}</p>
          <KeyValueLine label="Invested" value={left ? 'No total' : cash(account.totalInvested)} />
          <KeyValueLine label="Unrealised" value={left ? 'No total' : splitsUnread ? 'Not known' : missing ? 'Price missing' : signed(account.unrealisedPnl, 2)} />
          {account.rates?.map(r => <KeyValueLine key={r.from} label={`${wholeMoneyNamed(1, r.from)} counted as`} value={`${r.rate.toFixed(4)} ${r.to}, ${dayMonth(r.session)}`} />)}
          <PaperAccountCharts positions={account.positions.filter(p => !p.notCounted)} totalMarketValue={account.marketValue} equityCurve={account.equityCurve} equityTo={account.equityTo} startingEquity={account.startingEquity} currency={account.currency} />
        </OpeningRow>
        {/* The same minimum as the track record: a rate or expectancy from a handful of closed trades would read as
            a result (2 wins of 2 is not 100%). Under it the count is said, "3 closed · 2 won", and nothing is
            averaged. Realised is a sum, not a rate. */}
        <OpeningRow name="Closed trades" icon={History} second={!account.closedTrades ? 'None yet'
          : account.closedTrades >= MIN_SAMPLE_FOR_CONFIDENCE ? `${account.closedTrades} closed · ${account.winRate}% won` : `${account.closedTrades} closed · ${won} won`}>
          <KeyValueLine label="Realised" value={left ? 'No total' : signed(account.realisedPnl, 2)} />
          {!!account.closedBeforeCurrencyCost && <p className="text-sub text-ink-3">{closedBeforeCurrencyCostWords(account.closedBeforeCurrencyCost, account.closedTrades)}</p>}
          {few && <p className="text-sub text-ink-3">Lyra shows a win rate, averages and expectancy after {MIN_SAMPLE_FOR_CONFIDENCE} closed trades.</p>}
          {!left && account.closedTrades >= MIN_SAMPLE_FOR_CONFIDENCE && <>
            <KeyValueLine label="Average win" value={signed(account.avgWin, 2)} />
            <KeyValueLine label="Average loss" value={signed(-account.avgLoss, 2)} />
            <KeyValueLine label="Expectancy" value={signed(account.expectancy, 2)} />
          </>}
        </OpeningRow>
      </>
      {children}
    </ListCard>}
  </>;
}
