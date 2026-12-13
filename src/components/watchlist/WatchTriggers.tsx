'use client';

import { Sentences } from '@/components/Sentences';
import { AsOfMark } from '@/components/tickers/AsOfMark';
import { TapTip } from '@/components/TapTip';
import { Fragment, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowUpRight, ChevronDown } from 'lucide-react';
import { PriceAsOf } from '@/components/tickers/PriceAsOf';
import { StatusBadge } from '@/components/StatusBadge';
import { TickerLogo } from '@/components/TickerLogo';
import { LevelBar } from '@/components/visual/SharedVisuals';
import { formatCurrency, formatNumber, formatPercent, formatSignedNumber, formatSignedPercent, toneClass } from '@/lib/format';
import { NO_DAY_CHANGE } from '@/lib/day-change';
import { buildLocalWatchlistRows } from '@/lib/local-dashboard';
import { loadLocalWatchlist, WATCHLIST_CHANGED_EVENT, type LocalWatchItem } from '@/lib/local-watchlist';
import { currencyForSymbol } from '@/lib/symbols';
import { watchRuleReason } from '@/lib/watch-rule-reason';
import { useSoloQuotes } from '@/lib/use-solo-quotes';
import { SOLO_NOT_SCORED_NOTE } from '@/lib/solo-not-scored';
import { useSplitHistory } from '@/lib/use-split-history';
import type { SignalRow, WatchlistRow } from '@/types/scanner';
import { SCORE_BANDS_SENTENCE } from '@/lib/score-bands';
import { TableHeading, sortedTableRows, useTableSort } from '@/components/tables/heading';
import { FIXED_ACTION_CELL, FIXED_ACTION_HEAD, FIXED_KEY_CELL, FIXED_KEY_HEAD } from '@/components/tables/fit';

interface Props {
  /** Account rows from the server; ignored in Solo, where the rules live in this browser. */
  rows: WatchlistRow[];
  signals: SignalRow[];
  soloMode: boolean;
  simple?: boolean;
  /** The page already prints the not-scored note over the reader's own rules: say it once. */
  scanNoteShownAbove?: boolean;
}

/** The server's rows, or Solo's rules from this device with the same gates applied. */
function useTriggerRows({ rows, signals, soloMode }: Props): WatchlistRow[] {
  const [items, setItems] = useState<LocalWatchItem[]>([]);
  const quotes = useSoloQuotes(signals, soloMode);
  const splitHistory = useSplitHistory(items.filter((item) => item.targetBuyPrice).map((item) => item.symbol));

  useEffect(() => {
    if (!soloMode) return;
    const sync = () => setItems(loadLocalWatchlist());
    sync();
    window.addEventListener(WATCHLIST_CHANGED_EVENT, sync);
    return () => window.removeEventListener(WATCHLIST_CHANGED_EVENT, sync);
  }, [soloMode]);

  return soloMode ? buildLocalWatchlistRows(items, signals, quotes, splitHistory) : rows;
}

const triggerWord = (item: WatchlistRow) => (item.levelUnchecked ? 'not checked' : item.triggerState.replaceAll('_', ' '));

function mobileTriggerText(item: WatchlistRow): string {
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
  const watchlist = useTriggerRows(props);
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

  if (props.soloMode && watchlist.length === 0) {
    return (
      <p className="px-3 py-6 text-center text-xs text-ink-3">
        <Sentences headline="No names with a target price yet." headlineClassName="text-ink" lines={['Add one with the watch rule form to see its trigger here.']} />
      </p>
    );
  }

  return (
    <>
      {props.soloMode && !props.scanNoteShownAbove && watchlist.some((item) => item.scanned === false) && (
        <p className="border-b border-line px-3 py-2 font-mono text-xs text-ink-3">{SOLO_NOT_SCORED_NOTE}</p>
      )}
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
                        aria-label={`${isOpen ? 'Hide' : 'Show'} RSI, MACD, volume and notes for ${item.symbol}`}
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
                      {item.notes && <p className="mt-1 whitespace-normal break-words font-sans text-xs leading-5 text-ink-3">{item.notes}</p>}
                    </td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      <div data-watch-list className={`divide-y divide-line ${props.simple ? '' : 'md:hidden'}`}>
        {watchlist.map((item) => (
          <Link prefetch={false} href={`/tickers/${item.symbol}`} className="block px-3 py-3" key={item.symbol}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 flex-1 items-start gap-2">
                <TickerLogo symbol={item.symbol} companyName={item.companyName} size={22} />
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-lg font-semibold">{item.symbol}</p>
                  <p className="font-mono text-xs text-ink-3">
                    {formatCurrency(item.currentPrice, currencyForSymbol(item.symbol))} | target{' '}
                    {item.targetBuyZone === null
                      ? `score ≥${item.targetSignalScore}`
                      : formatCurrency(item.targetBuyZone, currencyForSymbol(item.symbol))}
                  </p>
                  {Number.isFinite(item.currentPrice) && <PriceAsOf stamp={item.priceAsOf} symbol={item.symbol} sessionDate={item.priceSessionDate} priceDay={item.priceBarDay} priceFinal={item.priceFinal} source={item.priceSource} readerZone={readerZone} />}
                  {/* Row 519, A5: on the Simple card the row leads with where the price sits against the level,
                      as the shared level bar, carrying the engine's own gap. A score-only rule, an unchecked
                      level or a missing price keeps the words. */}
                  {props.simple && (
                    <div className="mt-2 w-full" data-level-gap>
                      {item.targetBuyZone !== null && !item.levelUnchecked && Number.isFinite(item.currentPrice) && Number.isFinite(item.distanceToTarget) ? (
                        <LevelBar
                          current={item.currentPrice}
                          level={item.targetBuyZone}
                          distance={item.distanceToTarget}
                          currency={currencyForSymbol(item.symbol)}
                          asOf={item.priceFinal === false ? 'price in the session now' : 'last close'}
                        />
                      ) : (
                        <p className="text-xs font-semibold text-accent">Level gap: {levelGapText(item)}</p>
                      )}
                    </div>
                  )}
                </div>
              </div>
              <div className="text-right font-mono">
                <p className="text-xs uppercase tracking-[0.12em] text-ink-3">Setup</p>
                <p>
                  {item.scanned === false ? '-' : <>{item.signalScore}<span className={`block text-xs ${toneClass(item.scoreDelta)}`}>Score change {formatSignedNumber(item.scoreDelta, 0)}</span><AsOfMark open={item.scoreOpen} scoredThrough={item.scoredThrough} className="block font-sans" />{(item.alertScanScore != null || item.scanScoreOnly) && <span className="block text-[11px] text-ink-3">{item.scanScoreOnly ? 'Personal alert scan' : `Alert scan ${item.alertScanScore}`}</span>}</>}
                </p>
                <p className="text-xs text-accent">{mobileTriggerText(item)}</p>
              </div>
            </div>
            <p className="mt-2 font-mono text-xs text-ink-2">
              RSI {formatNumber(item.rsi)} | MACD Histogram {formatNumber(item.macdHistogram, 2)} | Vol {formatNumber(item.volumeRatio, 2)}x
            </p>
            {!props.simple && <p className="mt-1 font-mono text-xs text-ink-2" data-level-gap>Level gap: {levelGapText(item)}</p>}
            {item.levelNote && <p className="mt-1 text-sm leading-5 text-accent">{item.levelNote}</p>}
          </Link>
        ))}
      </div>
    </>
  );
}

/** xl-only: on mobile this re-listed the whole watchlist directly under the card list. */
export function TriggerExplanations(props: Props) {
  const watchlist = useTriggerRows(props);

  return (
    <section className="terminal-panel hidden rounded-panel p-3 xl:block">
      <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-ink-title">Trigger explanations</h2>
      <div className="mt-3 space-y-3">
        {watchlist.map((item) => (
          <div className="border-b border-line pb-3 last:border-b-0 last:pb-0" key={item.symbol}>
            <div className="flex justify-between font-mono text-xs">
              <span className="font-semibold text-ink">{item.symbol}</span>
              <span className="text-accent">{triggerWord(item)}</span>
            </div>
            {/* Your own rule first (price, then score); the engine's confirmation note is context after it. */}
            <p className="mt-1 text-xs leading-5 text-ink-2">{item.levelNote ?? watchRuleReason(item) ?? item.notes}</p>
            {!item.levelNote && item.explanation.missingConfirmation[0] && (
              <p className="mt-0.5 text-[11px] leading-4 text-ink-3">Also: {item.explanation.missingConfirmation[0]}</p>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
