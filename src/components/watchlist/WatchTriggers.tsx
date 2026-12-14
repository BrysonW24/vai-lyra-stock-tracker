'use client';

import { AsOfMark } from '@/components/tickers/AsOfMark';
import { TapTip } from '@/components/TapTip';
import { Fragment, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowUpRight, ChevronDown, Star, X } from 'lucide-react';
import { EmptyState, ScoreChip, Tag } from '@/components/ScreenKit';
import { PriceAsOf } from '@/components/tickers/PriceAsOf';
import { StatusBadge } from '@/components/StatusBadge';
import { TickerLogo } from '@/components/TickerLogo';
import { useRouter } from 'next/navigation';
import { LevelBar } from '@/components/visual/SharedVisuals';
import { formatCurrency, formatNumber, formatPercent, formatSignedNumber, formatSignedPercent, toneClass } from '@/lib/format';
import { dayChangeOf, NO_DAY_CHANGE } from '@/lib/day-change';
import { buildLocalWatchlistRows } from '@/lib/local-dashboard';
import { loadLocalWatchlist, removeLocalWatchItem, WATCHLIST_CHANGED_EVENT, WATCHLIST_EDIT_EVENT, type LocalWatchItem } from '@/lib/local-watchlist';
import { currencyForSymbol } from '@/lib/symbols';
import { watchRuleReason } from '@/lib/watch-rule-reason';
import { useSoloQuotes } from '@/lib/use-solo-quotes';
import { outsideScan } from '@/lib/solo-not-scored';
import { DEFAULT_TARGET_SIGNAL_SCORE, nearPriceLevel } from '@/lib/watchlist-rule';
import { useSplitHistory } from '@/lib/use-split-history';
import type { SignalRow, SignalStatus, WatchlistRow } from '@/types/scanner';
import { SCORE_BANDS_SENTENCE } from '@/lib/score-bands';
import { TableHeading, sortedTableRows, useTableSort } from '@/components/tables/heading';
import { FIXED_ACTION_CELL, FIXED_ACTION_HEAD, FIXED_KEY_CELL, FIXED_KEY_HEAD } from '@/components/tables/fit';

interface Props {
  /** Account rows from the server; ignored in Solo, where the rules live in this browser. */
  rows: WatchlistRow[];
  signals: SignalRow[];
  soloMode: boolean;
  simple?: boolean;
}

/** A Solo name saved with no price level: on the list with its price and score, and no level line. */
type Row = WatchlistRow & { watchOnly?: boolean };

type LocalQuote = { price?: number | null; changePercent?: number | null; asOf?: string | null; sessionDate?: string; source?: string };

function watchOnlyRow(item: LocalWatchItem, signal: SignalRow | undefined, quote: LocalQuote | undefined): Row {
  const scanned = signal != null && signal.close > 0 && !signal.sample;
  return {
    watchOnly: true,
    symbol: item.symbol,
    companyName: signal?.companyName ?? item.symbol,
    category: 'Local watchlist',
    targetBuyZone: null,
    currentPrice: scanned ? signal.close : (quote?.price ?? Number.NaN),
    dayChangePct: dayChangeOf(scanned, signal?.priceChange1d, quote?.changePercent),
    distanceToTarget: Number.NaN,
    signalScore: signal?.score ?? 0,
    scoreDelta: signal?.scoreDelta ?? 0,
    ...(signal?.priceFinal === false ? { scoreOpen: true, scoredThrough: signal.scoredThrough ?? null } : {}),
    signalStatus: (signal?.status ?? 'no_signal') as SignalStatus,
    triggerState: 'not_ready',
    targetSignalScore: item.targetSignalScore ?? DEFAULT_TARGET_SIGNAL_SCORE,
    scanned,
    priceAsOf: scanned ? signal.lastUpdated : (quote?.asOf ?? null),
    ...(scanned && signal.priceDay && signal.scoredOn === 'daily' ? { priceBarDay: signal.priceDay, priceFinal: signal.priceFinal } : {}),
    ...(!scanned && quote?.sessionDate ? { priceSessionDate: quote.sessionDate, priceSource: quote.source } : {}),
    rsi: signal?.rsi ?? Number.NaN,
    macdHistogram: signal?.macdHistogram ?? Number.NaN,
    volumeRatio: signal?.volumeRatio ?? Number.NaN,
    alertStatus: 'Device only',
    notes: item.notes ?? '',
    explanation: signal?.explanation ?? { action: 'hold', triggeredBecause: [], missingConfirmation: [], riskNotes: [] },
  };
}

/**
 * The server's rows, or Solo's names from this device with the same gates applied. Solo keeps the
 * order the reader saved them in, and a name with no price level is still a row.
 */
function useTriggerRows({ rows, signals, soloMode }: Props): { rows: Row[]; items: LocalWatchItem[]; loading: boolean } {
  // Null until this device's list has been read, so a saved list never flashes as empty.
  const [stored, setItems] = useState<LocalWatchItem[] | null>(null);
  const items = stored ?? [];
  const quotes = useSoloQuotes(signals, soloMode);
  const splitHistory = useSplitHistory(items.filter((item) => item.targetBuyPrice).map((item) => item.symbol));

  useEffect(() => {
    if (!soloMode) return;
    const sync = () => setItems(loadLocalWatchlist());
    sync();
    window.addEventListener(WATCHLIST_CHANGED_EVENT, sync);
    return () => window.removeEventListener(WATCHLIST_CHANGED_EVENT, sync);
  }, [soloMode]);

  if (!soloMode) return { rows, items: [], loading: false };
  const levelled = new Map(buildLocalWatchlistRows(items, signals, quotes, splitHistory).map((row) => [row.symbol, row]));
  const signalBySymbol = new Map(signals.map((signal) => [signal.symbol, signal]));
  return {
    rows: items.map((item) => levelled.get(item.symbol) ?? watchOnlyRow(item, signalBySymbol.get(item.symbol), quotes[item.symbol])),
    items,
    loading: stored === null,
  };
}

/** What Edit level hands the form: a device name, or an account row with its id. */
function editItem(item: LocalWatchItem & { id?: string }) {
  window.dispatchEvent(new CustomEvent(WATCHLIST_EDIT_EVENT, { detail: item }));
  document.getElementById('watch-rule')?.scrollIntoView?.({ block: 'nearest' });
}

/** Change or remove a watched name. */
function RowActions({ item, onRemove, busy, error }: { item: LocalWatchItem & { id?: string }; onRemove: () => void; busy?: boolean; error?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      <button type="button" onClick={() => editItem(item)} aria-label={`Edit watch rule for ${item.symbol}`} className="inline-flex min-h-11 items-center rounded-cell px-2 text-xs text-accent hover:underline">
        Edit level
      </button>
      <button
        type="button"
        aria-label={`Stop watching ${item.symbol}`}
        onClick={onRemove}
        disabled={busy}
        className="flex min-h-11 min-w-11 items-center justify-center rounded-cell p-1 text-ink-dim transition-colors hover:bg-negative/10 hover:text-negative"
      >
        <X size={12} />
      </button>
      {error && <p role="alert" className="text-xs text-negative">{error}</p>}
    </div>
  );
}

/** An account row's actions: Remove switches the row off by its id and reads the page again. */
function AccountRowActions({ id, item }: { id: string; item: LocalWatchItem & { id?: string } }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function remove() {
    setBusy(true);
    setError(undefined);
    try {
      const response = await fetch('/api/watchlist', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
      const result = (await response.json()) as { ok: boolean; error?: string };
      if (result.ok) router.refresh();
      else setError(result.error || 'Could not remove it, try again.');
    } catch {
      setError('Could not remove it, try again.');
    } finally {
      setBusy(false);
    }
  }
  return <RowActions item={item} onRemove={() => void remove()} busy={busy} error={error} />;
}

/** Your own rule first (price, then score); the engine's confirmation note is context after it. */
function Reason({ item }: { item: Row }) {
  const reason = item.watchOnly ? item.notes : (item.levelNote ?? watchRuleReason(item));
  const also = !item.watchOnly && !item.levelNote ? item.explanation?.missingConfirmation?.[0] : undefined;
  if (!reason && !also) return null;
  return (
    <div data-watch-reason>
      {reason && <p className="whitespace-normal break-words font-sans text-xs leading-5 text-ink-2">{reason}</p>}
      {also && <p className="font-sans text-xs leading-5 text-ink-3">Also: {also}</p>}
    </div>
  );
}

const triggerWord = (item: Row) => (item.watchOnly ? '-' : item.levelUnchecked ? 'not checked' : item.triggerState.replaceAll('_', ' '));

function mobileTriggerText(item: Row): string {
  if (item.levelUnchecked) return 'Level not checked';
  const status = item.triggerState === 'triggered' ? 'Alert rule met' : triggerWord(item);
  if (item.targetBuyZone === null || !Number.isFinite(item.distanceToTarget)) return status;
  if (item.distanceToTarget === 0) return `Price is at your level · ${status}`;
  if (item.distanceToTarget < 0) return `Price is below your level · ${status}`;
  return status;
}

function levelGapText(item: WatchlistRow): string {
  if (item.targetBuyZone === null) return 'Score-only rule';
  if (item.levelUnchecked) return 'Level not checked';
  const gap = item.distanceToTarget;
  if (!Number.isFinite(gap)) return 'Gap unavailable';
  if (gap === 0) return '0.0% at level';
  const direction = gap > 0 ? 'above' : 'below';
  if (Math.abs(gap) < 0.05) return `<0.1% ${direction}`;
  return `${gap > 0 ? '+' : '-'}${formatPercent(Math.abs(gap))} ${direction}`;
}

/** Below xl the cells sit 8px apart, so the table fits 721px at 768. */
const cell = 'px-2 py-2 xl:px-3';

function Detail({ label, title, children }: { label: string; title?: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline gap-2">
      <dt className="font-sans text-ink-3" title={title}>{label}</dt>
      <dd className="text-ink-title">{children}</dd>
    </div>
  );
}

export function WatchTriggers(props: Props) {
  const { rows: watchlist, items, loading } = useTriggerRows(props);
  /** The row's Edit level and Remove: a device name in Solo, an account row with an id. */
  function actionsFor(item: Row) {
    const local = items.find((saved) => saved.symbol === item.symbol);
    if (local) return <RowActions item={local} onRemove={() => removeLocalWatchItem(local.symbol)} />;
    const id = item.id;
    if (!id) return null;
    const rule = { id, symbol: item.symbol, targetBuyPrice: item.targetBuyZone ?? undefined, targetSignalScore: item.targetSignalScore, notes: item.notes };
    return <AccountRowActions id={id} item={rule} />;
  }
  const { sort: tableSort, toggle: toggleTableSort } = useTableSort<'ticker' | 'day' | 'gap'>();
  const tableRows = sortedTableRows(watchlist, tableSort, (item, key) => {
    switch (key) {
      case 'ticker': return item.symbol;
      case 'day': return item.dayChangePct;
      case 'gap': return item.targetBuyZone != null && item.targetBuyZone > 0 && !item.levelUnchecked ? item.distanceToTarget : null;
    }
  });
  const [open, setOpen] = useState<string[]>([]);
  const [readerZone, setReaderZone] = useState<string>();
  useEffect(() => setReaderZone(Intl.DateTimeFormat().resolvedOptions().timeZone), []);

  if (loading) return <div className="h-24" aria-busy="true" />;

  if (watchlist.length === 0) {
    return (
      <div data-watchlist-empty>
        <EmptyState icon={Star} line="Not watching anything yet." action={<p className="text-sm text-ink-2">Add a ticker above.</p>} />
      </div>
    );
  }

  return (
    <>
      {/* Row 615: the table fits its box at laptop and tablet widths. It used to be 14 columns and at least
          1120px, so at 1280 (797px beside the watch rule form) and 768 (721px) the last columns sat behind a
          sideways scroll. The columns that judge a trigger stay; Category, the three technicals, the level
          note and the note fold into a detail row each name opens, where nothing is cut. Cells are 8px
          apart below xl. */}
      <div className={props.simple ? 'hidden' : 'hidden overflow-x-auto md:block'}>
        <table className="w-full text-left text-xs" data-watch-table>
          <thead className="bg-chrome font-mono uppercase text-ink-3">
            <tr>
              <TableHeading label="Ticker" help="Name you watch. Opens its name page." className={`${cell} ${FIXED_KEY_HEAD}`} sortKey="ticker" sort={tableSort} onSort={toggleTableSort} />
              <TableHeading label="Your level" help="The price or setup score you asked to be told about; mixed rule types are not sorted together." className={cell} />
              <TableHeading label="Current" help="Latest usable price in the name's currency, with its source date below." className={cell} />
              <TableHeading label="Day" help="Measured one-day percentage change; missing changes sort last." className={cell} sortKey="day" sort={tableSort} onSort={toggleTableSort} />
              <TableHeading label="Gap, %" help="Percent above (+) or below (-) your price level; score-only and unchecked levels sort last." className={cell} sortKey="gap" sort={tableSort} onSort={toggleTableSort} />
              <th scope="col" className={cell} title="Setup score from the latest scan" aria-description="Setup score from the latest scan; unscanned names have no score.">
                <TapTip label="Setup" overlay>
                  Setup score 0-100 shown on the name page (RSI reset + improving MACD histogram + price near the 60-bar low + trend + volume). An account alert uses its stored scan score, named separately when it differs. {SCORE_BANDS_SENTENCE} A high score = a beaten-down name showing an early turn, not buying strength.
                </TapTip>
              </th>
              <TableHeading label="Status" help="On an account this is the stored alert scan status; on Solo it is the setup status." className={cell} />
              <TableHeading label="Alert" help="Whether your own price or score rule has been reached." className={cell} />
              <th scope="col" className={`${cell} ${FIXED_ACTION_HEAD}`} title="Open the technical and note details for this row" aria-description="Open the technical and note details for this row.">
                <span className="sr-only">Details</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {tableRows.map((item) => {
              const isOpen = open.includes(item.symbol);
              const detailId = `watch-detail-${item.symbol.replace(/[^A-Za-z0-9-]/g, '-')}`;
              return (
                <Fragment key={item.symbol}>
                  <tr className="font-mono text-ink-title hover:bg-line/30">
                    <td className={`${cell} font-semibold text-ink ${FIXED_KEY_CELL}`}>
                      <Link prefetch={false} href={`/tickers/${item.symbol}`} className="inline-flex items-center gap-1.5">
                        <TickerLogo symbol={item.symbol} companyName={item.companyName} size={16} />
                        {item.symbol} <ArrowUpRight size={11} />
                      </Link>
                      <span className="block max-w-[11rem] whitespace-normal break-words font-sans font-normal text-ink-3">{item.companyName}</span>
                    </td>
                    <td className={cell}>
                      {item.targetBuyZone === null
                        ? `score ≥${item.targetSignalScore}`
                        : formatCurrency(item.targetBuyZone, currencyForSymbol(item.symbol))}
                    </td>
                    <td className={cell}>
                      {formatCurrency(item.currentPrice, currencyForSymbol(item.symbol))}
                      {Number.isFinite(item.currentPrice) && <PriceAsOf stamp={item.priceAsOf} symbol={item.symbol} sessionDate={item.priceSessionDate} priceDay={item.priceBarDay} priceFinal={item.priceFinal} source={item.priceSource} readerZone={readerZone} className="block" />}
                    </td>
                    <td className={cell}>{item.dayChangePct == null ? <span className="font-sans text-ink-3">{NO_DAY_CHANGE}</span> : <span className={toneClass(item.dayChangePct)}>{formatSignedPercent(item.dayChangePct)}</span>}</td>
                    <td className={`${cell} whitespace-normal`} data-level-gap>{levelGapText(item)}</td>
                    <td className={cell}>
                      {item.scanned === false ? '-' : <>{item.signalScore} <span className={toneClass(item.scoreDelta)}>{formatSignedNumber(item.scoreDelta, 0)}</span><AsOfMark open={item.scoreOpen} scoredThrough={item.scoredThrough} className="block font-sans" />{(item.alertScanScore != null || item.scanScoreOnly) && <span className="block text-[11px] text-ink-3">{item.scanScoreOnly ? 'Personal alert scan' : `Alert scan ${item.alertScanScore}`}</span>}</>}
                    </td>
                    <td className={cell}>
                      {item.scanned === false ? <span className="text-ink-3">Not scored yet</span> : <StatusBadge status={item.signalStatus} />}
                    </td>
                    <td className={`${cell} text-accent`}>{triggerWord(item)}</td>
                    <td className={`${cell} text-right ${FIXED_ACTION_CELL}`}>
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        aria-controls={detailId}
                        aria-label={`${isOpen ? 'Hide' : 'Show'} ${actionsFor(item) ? 'RSI, MACD, volume, notes, Edit level and Remove' : 'RSI, MACD, volume and notes'} for ${item.symbol}`}
                        onClick={() => setOpen((current) => (current.includes(item.symbol) ? current.filter((s) => s !== item.symbol) : [...current, item.symbol]))}
                        className="grid h-11 w-11 place-items-center rounded-cell text-ink-3 transition hover:bg-line/40 hover:text-ink"
                      >
                        <ChevronDown size={15} className={`transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                      </button>
                    </td>
                  </tr>
                  <tr id={detailId} hidden={!isOpen} className="bg-panel-deep/40" data-watch-detail>
                    <td colSpan={9} className="px-3 py-2.5">
                      <dl className="grid grid-cols-2 gap-x-6 gap-y-1.5 font-mono lg:grid-cols-4">
                        <Detail label="Category">{item.category}</Detail>
                        <Detail label="RSI (0-100)" title="Relative strength index. Under 30 is oversold, over 70 is overbought.">{formatNumber(item.rsi)}</Detail>
                        <Detail label="MACD trend" title="The MACD histogram. Above 0 the short-term trend is rising, below 0 it is falling.">{formatNumber(item.macdHistogram, 2)}</Detail>
                        <Detail label="Volume vs normal, x" title="Volume against its usual level. 1.0x is a normal day.">{formatNumber(item.volumeRatio, 2)}x</Detail>
                      </dl>
                      {item.levelNote && <p className="mt-2 whitespace-normal font-sans text-xs leading-5 text-accent">{item.levelNote}</p>}
                      {!item.levelNote && <div className="mt-2"><Reason item={item} /></div>}
                      {item.notes && !item.watchOnly && <p className="mt-1 whitespace-normal break-words font-sans text-xs leading-5 text-ink-3">{item.notes}</p>}
                      {actionsFor(item)}
                    </td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      <ul data-watch-list className={props.simple ? '' : 'md:hidden'}>
        {watchlist.map((item) => {
          const currency = currencyForSymbol(item.symbol);
          const scanned = item.scanned !== false;
          const barReady = item.targetBuyZone !== null && !item.levelUnchecked && Number.isFinite(item.currentPrice) && Number.isFinite(item.distanceToTarget);
          return (
            // The level comes before the score in reading order (row 519); the score is placed top right.
            <li className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 border-b border-line px-4 py-3 last:border-b-0" key={item.symbol} data-watch-row>
              <Link prefetch={false} href={`/tickers/${item.symbol}`} className="flex min-h-11 min-w-0 items-center gap-3">
                <TickerLogo symbol={item.symbol} companyName={item.companyName} size={36} />
                <span className="min-w-0">
                  <span className="block truncate text-base font-semibold text-ink">{item.symbol}</span>
                  {item.companyName && item.companyName !== item.symbol && <span className="block truncate text-xs text-ink-3">{item.companyName}</span>}
                </span>
              </Link>
              <div className="col-span-2 min-w-0">
                <p className="mt-1 flex flex-wrap items-baseline gap-x-2 font-mono text-sm tabular-nums">
                  {Number.isFinite(item.currentPrice) ? <span data-row-price className="text-base font-semibold text-ink">{formatCurrency(item.currentPrice, currency)}</span> : <span className="font-sans text-ink-3">Price unavailable</span>}
                  {item.dayChangePct == null ? <span className="font-sans text-ink-3">{NO_DAY_CHANGE}</span> : <span className={toneClass(item.dayChangePct)}>{formatSignedPercent(item.dayChangePct)} today</span>}
                  {item.triggerState === 'triggered' && !item.watchOnly && !item.levelUnchecked ? <Tag kind="good">Alert rule met</Tag> : nearPriceLevel(item) && !item.watchOnly && !item.levelUnchecked ? <Tag kind="caution">Near your level</Tag> : null}
                  {!item.watchOnly && !(props.simple && barReady) && (
                    <span className="text-ink-2">target {item.targetBuyZone === null ? `score ≥${item.targetSignalScore}` : formatCurrency(item.targetBuyZone, currency)}</span>
                  )}
                </p>
                {Number.isFinite(item.currentPrice) && <PriceAsOf stamp={item.priceAsOf} symbol={item.symbol} sessionDate={item.priceSessionDate} priceDay={item.priceBarDay} priceFinal={item.priceFinal} source={item.priceSource} readerZone={readerZone} />}
                {/* Where the price sits against the reader's level, carrying the engine's own gap. A
                    score-only rule, an unchecked level or a missing price keeps words; a name with no
                    level has no level line. */}
                {!item.watchOnly && props.simple && (
                  <div className="mt-2 w-full" data-level-gap>
                    {barReady ? (
                      <LevelBar
                        current={item.currentPrice}
                        level={item.targetBuyZone}
                        distance={item.distanceToTarget}
                        currency={currency}
                        asOf={item.priceFinal === false ? 'price in the session now' : 'last close'}
                      />
                    ) : (
                      <p className="text-sm text-ink-2">Level gap: {levelGapText(item)}</p>
                    )}
                  </div>
                )}
                {!item.watchOnly && !props.simple && <p className="mt-1 text-sm text-ink-2" data-level-gap>Level gap: {levelGapText(item)}</p>}
                {item.levelNote && <p className="mt-1 text-sm leading-5 text-accent">{item.levelNote}</p>}
                {props.soloMode && outsideScan(item.symbol) && <p className="mt-1 text-xs text-ink-3">priced, not scored</p>}
                <details className="mt-1">
                  <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm text-blue-info">More</summary>
                  <div className="space-y-1 pb-1">
                    {scanned && (
                      <p className="font-mono text-xs text-ink-2">
                        <span className={toneClass(item.scoreDelta)}>Score change {formatSignedNumber(item.scoreDelta, 0)}</span>
                        <AsOfMark open={item.scoreOpen} scoredThrough={item.scoredThrough} className="block font-sans" />
                        {(item.alertScanScore != null || item.scanScoreOnly) && <span className="block text-ink-3">{item.scanScoreOnly ? 'Personal alert scan' : `Alert scan ${item.alertScanScore}`}</span>}
                      </p>
                    )}
                    <p className="font-mono text-xs text-ink-2">
                      RSI {formatNumber(item.rsi)} | MACD Histogram {formatNumber(item.macdHistogram, 2)} | Vol {formatNumber(item.volumeRatio, 2)}x
                    </p>
                    {!item.watchOnly && !item.levelUnchecked && <p className="text-xs text-ink-2">{mobileTriggerText(item)}</p>}
                    {!item.levelNote && <Reason item={item} />}
                    {item.notes && !item.watchOnly && <p className="break-words text-xs leading-5 text-ink-3">{item.notes}</p>}
                    {actionsFor(item)}
                  </div>
                </details>
              </div>
              <div className="col-start-2 row-start-1 self-center justify-self-end">
                <ScoreChip score={scanned ? item.signalScore : null} word />
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
