'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { CalendarDays, ClipboardList } from 'lucide-react';
import { AgainstIndexCard } from '@/components/portfolio/AgainstIndexCard';
import { Action, HeadlineFigure, ListCard, Notice, PlainRow, TickerRow } from '@/components/ScreenKit';
import { ChartOutline } from '@/components/ScreenKitCharts';
import { formatShares } from '@/lib/format';
import { handOver } from '@/lib/hand-over';
import { moveWithDay } from '@/lib/home-words';
import { moneyNamed, wholeMoneyNamed } from '@/lib/money-named';
import type { OnboardingState } from '@/lib/onboarding';
import { CHANGE_SETUP_HREF, FINISH_SETUP_HREF } from '@/lib/onboarding-beat';
import { signedPct } from '@/lib/portfolio-first-card';
import { ADD_PURCHASE_DATE_HREF, bookTotals, currencyOf, hasCost } from '@/lib/portfolio-totals';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import type { PortfolioHolding } from '@/types/scanner';
import { JoinLayout } from './JoinLayout';
import { lotsOf, useHoldingRows, useMoves } from './use-holding-rows';
import { WhatYouGet } from './WhatYouGet';

/** Leaves setup for `to` once it is finished. `then` runs first, only if finishing worked. */
export type Finish = (to: string, then?: () => void) => void;

const holdingsIn = (count: number) => (count === 1 ? 'Your first holding is in' : `Your ${count} holdings are in`);
/** The same, before they are all in the book: Skip brings them here, and finishing is what saves them. */
const holdingsNamed = (count: number) => (count === 1 ? 'Your first holding' : `Your ${count} holdings`);
const toneOf = (amount: number) => (amount > 0 ? 'up' : amount < 0 ? 'down' : 'flat');

/** One row a name: a share bought on several days is one holding. */
function byName(rows: PortfolioHolding[]): PortfolioHolding[][] {
  const names = new Map<string, PortfolioHolding[]>();
  for (const row of rows) names.set(row.symbol, [...(names.get(row.symbol) ?? []), row]);
  return [...names.values()];
}
const sharesOf = (lots: PortfolioHolding[]) => lots.reduce((sum, lot) => sum + lot.quantity, 0);

/** What a book with no purchase day can still say: what it has made so far. Nothing where any part of it is not known. */
function SoFar({ rows }: { rows: PortfolioHolding[] }) {
  const book = bookTotals(rows, null);
  const known = new Set(rows.map(currencyOf)).size === 1 && rows.every((row) => hasCost(row) && !row.splitUnclear && !row.splitCheck) && Number.isFinite(book.pnl) && Number.isFinite(book.pnlPct);
  const gain = `${book.pnl > 0 ? '+' : ''}${wholeMoneyNamed(book.pnl, book.currency)}`;
  return (
    <section aria-label="You so far" className="terminal-panel rounded-panel px-4">
      {known ? (
        <div className="pt-[16px]">
          <HeadlineFigure label="You so far" value={gain} change={`${signedPct(book.pnlPct)} on ${wholeMoneyNamed(book.cost, book.currency)} paid`} tone={toneOf(book.pnl)} />
        </div>
      ) : null}
      <ul>
        {byName(rows).map((lots) => {
          const [first] = lots;
          const worth = lots.reduce((sum, lot) => sum + lot.marketValue, 0);
          return (
            <TickerRow
              key={first.symbol} symbol={first.symbol}
              company={lots.length === 1 && hasCost(first) ? `${formatShares(first.quantity)} at ${moneyNamed(first.averagePrice, currencyOf(first))}` : `${formatShares(sharesOf(lots))} shares`}
              value={Number.isFinite(worth) ? wholeMoneyNamed(worth, currencyOf(first)) : moneyNamed(first.currentPrice, currencyOf(first))}
              sub={Number.isFinite(worth) ? 'Worth now' : 'Price now'}
            />
          );
        })}
      </ul>
    </section>
  );
}

/**
 * Setup's last screen (join-in-five-v3.html, frames 5 to 5e): the reader's own line beside the S&P 500, or what can be
 * shown before there is one. A line is only called ready once it is drawn. Every way out finishes setup first, but for
 * Back, which is there only when something could not be saved: a holding the server refuses is put right or removed there.
 */
export function JoinLast({ state, held, account, of, notice, error, onBack, finish }: {
  state: OnboardingState;
  held: ReadonlySet<string> | null;
  account: boolean;
  of: number;
  notice?: ReactNode;
  error?: ReactNode;
  onBack: () => void;
  finish: Finish;
}) {
  const lots = useMemo(() => lotsOf(state.portfolio), [state.portfolio]);
  const read = useHoldingRows(lots);
  const { moveOf, whenOf } = useMoves(read?.quotes);
  const [drawn, setDrawn] = useState(false);

  const names = [...new Set(lots.map(({ symbol }) => symbol))];
  const count = names.length;
  /** Not in the book yet. Null while the book has not been read: then neither is claimed. */
  const unsaved = held ? names.filter((symbol) => !held.has(symbol)) : null;
  const rows = read?.rows ?? null;
  const unpriced = rows ? byName(rows).filter(([row]) => !Number.isFinite(row.currentPrice)).map(([row]) => row.symbol) : [];
  const undated = lots.filter(({ purchaseDate }) => !purchaseDate).map(({ symbol }) => symbol);
  // Only a name held as one lot has a form with a day in it.
  const askDay = undated.find((symbol) => lots.filter((lot) => lot.symbol === symbol).length === 1);
  const allPriced = rows !== null && count > 0 && unpriced.length === 0;
  const lined = allPriced && undated.length < lots.length;

  const picture = count === 0 ? (held?.size ? null : <WhatYouGet />)
    : !rows ? (
      <section className="terminal-panel rounded-panel p-4" aria-label="Your holdings" aria-busy="true">
        <ChartOutline tall={112} />
        <span className="sr-only">Reading the prices</span>
      </section>
    ) : unpriced.length ? (
      <div className="grid gap-[12px]">
        <Notice
          kind="caution" icon={CalendarDays}
          headline={`No price for ${unpriced.length > 3 ? `${unpriced.length} holdings` : unpriced.join(', ')} yet`}
          lines={['Your line starts when every price is read.']}
        />
        <ListCard label="Your holdings">
          {byName(rows).map((held) => {
            const [row] = held;
            const priced = Number.isFinite(row.currentPrice);
            const pct = moveOf(row);
            const move = pct === null ? null : moveWithDay(signedPct(pct), whenOf(row));
            return (
              <TickerRow
                key={row.symbol} symbol={row.symbol} company={`${formatShares(sharesOf(held))} shares`}
                value={priced ? moneyNamed(row.currentPrice, currencyOf(row)) : 'No price'}
                sub={priced ? move?.text : !unsaved ? undefined : unsaved.includes(row.symbol) ? 'Not saved yet' : 'Saved'} subTone={priced && move?.known ? toneOf(pct!) : undefined}
              />
            );
          })}
        </ListCard>
      </div>
    ) : lined ? <AgainstIndexCard holdings={rows} account={account} plain onDrawn={setDrawn} />
    : <SoFar rows={rows} />;

  const title = count > 0 ? (lined && drawn ? 'Your line is ready' : unsaved?.length === 0 ? holdingsIn(count) : holdingsNamed(count)) : held?.size ? holdingsIn(held.size) : 'You are set up';
  return (
    <JoinLayout
      step={of} of={of} title={title} onBack={error ? onBack : undefined} notice={notice} error={error} picture={picture}
      sub={count === 0 && !held?.size ? 'Your line starts with your first holding' : unsaved?.length ? (unsaved.length === count ? 'Not saved yet' : `${unsaved.length} not saved yet`) : undefined}
    >
      {allPriced && askDay ? (
        <ListCard label="Add the day you bought">
          <PlainRow
            tall chevron icon={CalendarDays} name="Add the day you bought" second="Then Lyra draws your line against the S&P 500"
            onClick={() => finish(ADD_PURCHASE_DATE_HREF, () => handOver('purchase-date', askDay))}
          />
        </ListCard>
      ) : null}
      <div className="grid gap-[8px]">
        <Action wide onClick={() => finish('/')}>Open Home</Action>
        {count === 0 && !held?.size ? <Action wide quiet onClick={() => finish(ADD_PURCHASE_DATE_HREF)}>Add a holding</Action> : null}
      </div>
      <ListCard label="Finish setting up" foot={account ? undefined : ['Alerts need an account.']}>
        <PlainRow
          tall chevron icon={ClipboardList} group="practice" name="Finish setting up"
          second={account ? 'Risk, markets, names to watch, alerts' : 'Risk, markets, names to watch'}
          onClick={() => finish(isSupabaseConfigured() ? FINISH_SETUP_HREF : CHANGE_SETUP_HREF)}
        />
      </ListCard>
    </JoinLayout>
  );
}
