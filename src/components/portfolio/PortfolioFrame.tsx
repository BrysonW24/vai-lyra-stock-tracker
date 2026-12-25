'use client';

import { useEffect, useState } from 'react';
import { HeadlineFigure, kitLabelClass } from '@/components/ScreenKit';
import { Sentences } from '@/components/Sentences';
import { formatSharePrice, formatPercent } from '@/lib/format';
import type { DailyRates } from '@/lib/market/aud-per-usd';
import { compareWithIndex, coverWords, gapWords, leftOutWords, notCompared, notComparedWords, spread, type IndexSeries, type Share } from '@/lib/portfolio-frame';
import { isPriced, splitsUnchecked, uniqueNames } from '@/lib/portfolio-totals';
import { holdingsKey, requestHoldingActions, type ActionsBySymbol } from '@/lib/request-holding-actions';
import { dayWords } from '@/lib/track-record';
import { heldAndSold } from '@/lib/true-return/held-and-sold';
import { readSold } from '@/lib/true-return/read-sold';
import type { SoldShares } from '@/lib/true-return/sold-shares';
import type { PortfolioHolding } from '@/types/scanner';
import { PartOfWholeBar, StateFrame } from '@/components/visual/SharedVisuals';

interface Market {
  audPerUsd: number | null;
  rateSession: string | null;
  /** Each day's rate, for a book in both dollars. Null when not read. */
  rates?: DailyRates | null;
  indices: { USD: IndexSeries | null; AUD: IndexSeries | null };
  /** Index funds with dividends put back in. Left out of a reply from before they were read. */
  funds?: { USD: IndexSeries | null; AUD: IndexSeries | null };
}

const TOP = 5;
const share = (value: number) => `${value.toFixed(0)}%`;

/**
 * One spread (by name, theme or currency). Row 497 (V5B-068): it no longer repeats the split warning under each
 * heading; the line above the three says it once and names the holding. While splits are being checked the
 * shares wait.
 */
function Shares({ title, rows, pending }: { title: string; rows: Share[]; pending: boolean }) {
  return (
    <div>
      <p className="text-[12px] uppercase tracking-[0.12em] text-ink-3">{title}</p>
      <ul className="mt-1 space-y-0.5 font-mono text-xs text-ink-2">
        {(pending ? [] : rows.slice(0, TOP)).map((row) => (
          <li className="flex justify-between gap-3" key={row.name}>
            <span className="min-w-0 break-words">{row.name}</span>
            <span className="text-ink">{share(row.percent)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The book as a whole: the one return with sold shares counted, then its spread by name, theme and currency, and the
 * shares still held against an index.
 */
export function PortfolioFrame({ holdings, account = false, salesKept = false, base = null }: {
  holdings: PortfolioHolding[];
  account?: boolean;
  /** The sales are in an account. Otherwise they are in this device's trade log. */
  salesKept?: boolean;
  /** The currency of the reader's one total. */
  base?: string | null;
}) {
  const [market, setMarket] = useState<Market | 'unreadable' | null>(null);
  const [actions, setActions] = useState<ActionsBySymbol | null>(null);
  /** Null when the sales could not be read. */
  const [sold, setSold] = useState<SoldShares | null>(null);
  const held = holdingsKey(holdings);

  useEffect(() => {
    let live = true;
    // All before anything is drawn, so no figure changes its basis while it is being read. The shares sold are asked
    // for beside those held: their dividends and splits are in the return too.
    const book = async () => {
      const sales = await readSold(salesKept);
      const names = holdingsKey([...held.split(',').filter(Boolean), ...(sales?.symbols ?? [])].map((symbol) => ({ symbol })));
      const known = names ? await requestHoldingActions(names, account) : null;
      return { known, sold: sales?.shares(known) ?? null };
    };
    Promise.all([
      fetch('/api/portfolio/frame')
        .then(async (res) => (await res.json()) as Market)
        .catch(() => null),
      book(),
    ]).then(([body, read]) => {
      if (!live) return;
      setActions(read.known);
      setSold(read.sold);
      setMarket(body?.indices ? body : 'unreadable');
    });
    return () => {
      live = false;
    };
  }, [held, account, salesKept]);

  if (market === null) return <StateFrame title="Your portfolio as a whole" state={{ kind: 'loading' }}>{null}</StateFrame>;
  const known = market === 'unreadable' ? null : market;
  const { totalAud, byName, byTheme, byCurrency, leftOut } = spread(holdings, known?.audPerUsd ?? null);
  const compared = known ? compareWithIndex(holdings, known.indices, known.funds, actions) : [];
  // A read that failed outright leaves every currency without its index, and each is told so.
  const missing = notCompared(holdings, compared, known?.indices ?? {});
  const unchecked = splitsUnchecked(holdings);
  const whole = heldAndSold({ holdings, sold, market: known, actions, base });
  const uncheckedNames = uniqueNames(holdings.filter((holding) => holding.splitCheck === 'failed' && isPriced(holding))).join(', ');

  return (
    <section className="terminal-panel rounded-panel p-3" aria-label="Your portfolio as a whole">
      <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-ink-title">Your portfolio as a whole</h2>
      <div className="mt-3" data-held-and-sold={whole.figure ? 'figure' : 'none'}>
        {whole.figure ? (
          <HeadlineFigure label={whole.label} value={whole.figure.value} valueTone={whole.figure.tone} lines={whole.figure.money} />
        ) : (
          <p className={kitLabelClass}>{whole.label}</p>
        )}
        <p className="mt-2 text-xs leading-5 text-ink-2">
          <Sentences plain headline={whole.lines[0]!} lines={whole.lines.slice(1)} facts={whole.facts} />
        </p>
      </div>
      {!known?.audPerUsd && <p className="mt-3 text-xs text-accent">The Australian dollar rate could not be read, so US dollar holdings are left out.</p>}
      {totalAud > 0 && (
        <>
          <p className="mt-4 font-mono text-xs text-ink-2">
            About {formatSharePrice(totalAud, 'AUD')}
            {known?.audPerUsd && byCurrency.some((c) => c.name === 'USD') ? ` at ${known.audPerUsd} AUD per USD (European Central Bank, ${known.rateSession})` : ''}
            {unchecked && <span className="text-accent"> - {unchecked === 'pending' ? 'Checking splits' : `split unchecked for ${uncheckedNames}, so this may be off`}</span>}
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <div>
              <p className="text-xs uppercase tracking-[0.12em] text-ink-3">By name</p>
              {unchecked !== 'pending' && <PartOfWholeBar currency="AUD" parts={byName.map((row) => ({ label: row.name, value: totalAud * row.percent / 100 }))} />}
            </div>
            <Shares title="By theme" rows={byTheme} pending={unchecked === 'pending'} />
            <div>
              <p className="text-xs uppercase tracking-[0.12em] text-ink-3">By currency</p>
              {unchecked !== 'pending' && <PartOfWholeBar currency="AUD" parts={byCurrency.map((row) => ({ label: row.name, value: totalAud * row.percent / 100 }))} />}
            </div>
          </div>
          <p className="mt-2 text-[12px] text-ink-3">A company can sit in more than one theme.</p>
        </>
      )}
      {leftOut.length > 0 && <p className="mt-1 text-[12px] text-ink-3">Not counted: {leftOut.join(', ')}</p>}
      {compared.length > 0 && <p className={`mt-4 ${kitLabelClass}`}>Only the shares you still hold</p>}
      {compared.map((row) => (
        <div className="mt-2" key={row.currency}>
          <p className="text-sm font-semibold text-ink">
            {gapWords(row)}
            {/* The lead figure never reads as the whole book when it covers part of it. */}
            {row.leftOut.length > 0 ? <span className="font-normal text-ink-2"> - part of your holdings</span> : null}
          </p>
          <p className="mt-1 text-xs leading-5 text-ink-2">
            <Sentences
              plain
              headline={`${coverWords(row)}: ${formatPercent(row.yoursPct)} since you bought.`}
              lines={[
                `The same money in the ${row.index} on the same dates: ${formatPercent(row.indexPct)} (Yahoo Finance, as at ${row.indexDate}).`,
                row.withDividends ? `Yours includes ${formatSharePrice(row.dividends, row.currency)} of dividends since ${dayWords(row.since)}.` : null,
              ]}
              facts={[leftOutWords(row.leftOut, row.seriesFrom, row.withDividends)]}
            />
          </p>
        </div>
      ))}
      {missing.map((row) => (
        <p className="mt-3 text-xs leading-5 text-ink-2" key={row.currency}>
          <Sentences plain headline={notComparedWords(row)} facts={[leftOutWords(row.leftOut, row.seriesFrom)]} />
        </p>
      ))}
      {compared.length > 0 && (
        <p className="mt-1 text-[11px] max-md:text-xs leading-4 text-ink-3">
          US dollar holdings are set against the S&amp;P 500 and Australian dollar holdings against the ASX 200.
          {compared.some((row) => row.withDividends) ? ' Dividends are before tax and franking credits; the fund puts its own back in.' : null}
          {compared.some((row) => !row.withDividends) ? ' Where no dividends are named, both are price only, so that is not a like-for-like return.' : null}
          {' '}These count only the shares you still hold.
        </p>
      )}
    </section>
  );
}
