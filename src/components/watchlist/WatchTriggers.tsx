'use client';

import { moveDayWords } from '@/lib/home-words';
import { NewOrLasting } from '@/components/NewOrLasting';
import { HourlyBarsMark, hourlyMark } from '@/components/HourlyBarsMark';
import { AsOfMark } from '@/components/tickers/AsOfMark';
import { TapTip } from '@/components/TapTip';
import { Fragment, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowUpRight, ChevronDown } from 'lucide-react';
import { Action, EmptyState, KeyValueLine, NewsTag, RowActions as OpenActions, TextAction, Tag, TickerRow, type Fact } from '@/components/ScreenKit';
import { OpeningRow } from '@/components/ScreenKitForms';
import { useBookBell } from '@/components/watchlist/BookAlerts';
import { PriceAsOf } from '@/components/tickers/PriceAsOf';
import { StatusBadge } from '@/components/StatusBadge';
import { TickerLogo } from '@/components/TickerLogo';
import { useRouter } from 'next/navigation';
import { LevelBar } from '@/components/visual/SharedVisuals';
import { formatCurrency, formatNumber, formatPercent, formatSignedPercent, toneClass } from '@/lib/format';
import { dayMove, NO_DAY_CHANGE } from '@/lib/day-move';
import { buildLocalWatchlistRows } from '@/lib/local-dashboard';
import { loadLocalWatchlist, removeLocalWatchItem, WATCHLIST_CHANGED_EVENT, WATCHLIST_EDIT_EVENT, type LocalWatchItem } from '@/lib/local-watchlist';
import { tradeCurrency } from '@/lib/symbols';
import { watchRuleReason } from '@/lib/watch-rule-reason';
import { useSoloQuotes } from '@/lib/use-solo-quotes';
import { DEFAULT_TARGET_SIGNAL_SCORE, nearPriceLevel } from '@/lib/watchlist-rule';
import { useSplitHistory } from '@/lib/use-split-history';
import type { SignalRow, SignalStatus, WatchlistRow } from '@/types/scanner';
import { SCORE_BANDS_SENTENCE } from '@/lib/score-bands';
import { TableHeading, sortedTableRows, useTableSort } from '@/components/tables/heading';
import { FIXED_ACTION_CELL, FIXED_ACTION_HEAD, FIXED_KEY_CELL, FIXED_KEY_HEAD } from '@/components/tables/fit';
import { WatchlistSource } from '@/components/watchlist/WatchlistIntro';
import { companyLine } from '@/lib/group-names';
import { dayLabel } from '@/lib/local-day';
import type { RowNewsMark } from '@/lib/news/against-usual';
import { scanTimeWords, priceSources, sharedCloseDay, sourceTimeWords } from '@/lib/price-as-of';
import { changeText, isKnown, NO_SCORE_YET } from '@/lib/score-words';
import { ScoreLabel } from '@/components/track-record/ScoreLabel';

interface Props {
  /** Account rows from the server; ignored in Solo, where the rules live in this browser. */
  rows: WatchlistRow[];
  signals: SignalRow[];
  soloMode: boolean;
  /** The names are this device's, but the scores are the scan's: a visitor on Look around. */
  hostedScores?: boolean;
  simple?: boolean;
  /** Each scanned name's industry group, where the worker has one (src/lib/group-names.ts). */
  groups?: Readonly<Record<string, string>>;
  /** News against usual for the list's names, where it is counted: a mark for a name well above its usual week. */
  news?: { marks: Readonly<Record<string, RowNewsMark>>; notCounted: string | null };
}

/**
 * The card the list sits in, then the one line under it. The empty list's card stays while the add form's More is
 * open: the form is under it now, so a card that went away would move More from under the finger.
 */
function Card({ children, closeDay, from, soloMode, news }: { children: ReactNode; closeDay: string | null; from?: string; soloMode: boolean; news?: string | null }) {
  return (
    <>
      <section className="overflow-hidden rounded-panel border border-line bg-panel">{children}</section>
      <ScoreLabel />
      <WatchlistSource closeDay={closeDay} from={from} soloMode={soloMode} news={news} />
    </>
  );
}

/** A rule in words: the score it waits for and, when one is set, the price level. */
function ruleText(item: Row): string {
  const score = `Rule: a score of ${item.targetSignalScore} or more`;
  return item.targetBuyZone === null ? score : `${score}, at or under your ${formatCurrency(item.targetBuyZone, tradeCurrency(item.symbol))} level`;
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
    dayChangePct: dayMove(item.symbol, scanned ? { signal } : { quote })?.pct ?? null,
    distanceToTarget: Number.NaN,
    // Unscored stays unscored: a 0 here drew "0" and "flat" for a name the engine never scored.
    signalScore: signal?.score ?? null,
    scoreDelta: signal?.scoreDelta ?? null,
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
  // The form is under the list: its top goes under the page's top bar, so the bottom bar never covers its boxes.
  document.getElementById('watch-rule')?.scrollIntoView?.({ block: 'start' });
}

/**
 * An opened name's actions (review fix list, row 21): one main button, to the name's own page, and the rest one tap
 * down in a "More" row. Remove takes the name off at once, so it no longer sits beside the first thing pressed.
 */
function RowActions({ item, onRemove, busy, error }: { item: LocalWatchItem & { id?: string }; onRemove: () => void; busy?: boolean; error?: string }) {
  return (
    <>
      <div className="mt-[8px]">
        <Action wide href={`/tickers/${item.symbol}`} prefetch={false}>Open {item.symbol}</Action>
      </div>
      <ul data-row-more>
        <OpeningRow name="More" second="Edit level, Remove">
          <OpenActions>
            <TextAction label="Edit level" onClick={() => editItem(item)} ariaLabel={`Edit watch rule for ${item.symbol}`} />
            <TextAction label="Remove" danger onClick={onRemove} disabled={busy} ariaLabel={`Stop watching ${item.symbol}`} />
          </OpenActions>
        </OpeningRow>
      </ul>
      {error && <p role="alert" className="text-xs text-negative">{error}</p>}
    </>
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

const moveTone = (pct: number): Fact['tone'] => (pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat');

const triggerWord = (item: Row) => (item.watchOnly ? '-' : item.levelUnchecked ? 'not checked' : item.triggerState.replaceAll('_', ' '));

/**
 * A met alert rule, said in the opened row only: the render draws no tag for it on the row's face
 * (ruling, 21 Dec). The rule itself is the line above it, and this says which scan last found it met,
 * by that scan's own time. A row the scan wrote before it kept its time says it with no time.
 * Solo sends no alerts and has no alert rule, so there it says nothing.
 */
function metWords(item: Row, soloMode: boolean): string | null {
  if (soloMode) return null;
  const when = scanTimeWords(item.ruleReadAt, item.symbol);
  return when ? `Alert rule met at the last scan, ${when}` : 'Alert rule met';
}

/**
 * The wide table's rule word. On an account the column stays, "triggered" and all: a table column is not
 * a tag on the row's face. Solo sends no alerts, so a met rule is not said there either, as on the row.
 */
const tableTriggerWord = (item: Row, soloMode: boolean) =>
  soloMode && !item.watchOnly && !item.levelUnchecked && item.triggerState === 'triggered' ? '' : triggerWord(item);

function mobileTriggerText(item: Row, soloMode: boolean): string | null {
  if (item.levelUnchecked) return 'Level not checked';
  const status = item.triggerState === 'triggered' ? metWords(item, soloMode) : triggerWord(item);
  const where =
    item.targetBuyZone === null || !Number.isFinite(item.distanceToTarget) ? null
      : item.distanceToTarget === 0 ? 'Price is at your level'
        : item.distanceToTarget < 0 ? 'Price is below your level'
          : null;
  if (!status) return where;
  // Alone on its line it starts like a sentence; after "Price is below your level" it follows on.
  return where ? `${where} · ${status}` : status.charAt(0).toUpperCase() + status.slice(1);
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

/**
 * Where an opened row's RSI, MACD and volume come from and the last day they count, from the name's own scan row. No
 * row for the name, or an example one, gives no line; a row with no day gives the source alone.
 */
function readingsFrom(signal: SignalRow | undefined): string | null {
  if (!signal || signal.sample) return null;
  return signal.scoredDay ? `Worked out by Lyra from Yahoo Finance prices to ${dayLabel(signal.scoredDay)}` : 'Worked out by Lyra from Yahoo Finance prices';
}

/** Volume against its usual level, "2.64x"; a missing reading is a dash with no unit. */
const volumeText = (ratio: number) => (Number.isFinite(ratio) ? `${formatNumber(ratio, 2)}x` : '-');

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
  const soloScores = props.soloMode && !props.hostedScores;
  const bell = useBookBell();
  // The kit's tag draws nothing under its own thresholds; a row with no mark has no line at all.
  const newsMark = (symbol: string, more = '') => {
    const mark = props.news?.marks[symbol.toUpperCase()];
    return mark ? <span data-row-news className={`mt-1 block ${more}`.trim()}><NewsTag count={mark.count} usual={mark.usual} from={mark.from} /></span> : null;
  };
  const { rows: watchlist, items, loading } = useTriggerRows(props);
  const dayWords = (item: Row) => moveDayWords([item.moveDay ? { symbol: item.symbol, ...item.moveDay } : {
    symbol: item.symbol, priceDay: item.priceBarDay, priceFinal: item.priceFinal,
    sessionDate: item.priceSessionDate, asOf: item.priceAsOf,
  }]);
  const signalOf = new Map(props.signals.map((signal) => [signal.symbol, signal]));
  // A name added by hand has the scan's score alone, and a row whose prices could not be read keeps it: both are hourly.
  const hourly = (item: Row) => (item.scanned === false || !isKnown(item.signalScore) ? undefined : item.scanScoreOnly ? <HourlyBarsMark /> : hourlyMark(signalOf.get(item.symbol)));
  /** Under the opened row's readings, on the phone and in the table alike. */
  const readingsLine = (item: Row, className: string) => {
    const read = item.scanned !== false && [item.rsi, item.macdHistogram, item.volumeRatio].some(Number.isFinite);
    const words = read ? readingsFrom(signalOf.get(item.symbol)) : null;
    return words ? <p className={`text-xs text-ink-3 ${className}`.trim()} data-readings-from>{words}</p> : null;
  };
  /** The row's Open button, and Edit level and Remove behind More: a device name in Solo, an account row with an id. */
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

  if (loading) {
    return (
      <section className="overflow-hidden rounded-panel border border-line bg-panel">
        <div className="h-24" aria-busy="true" />
      </section>
    );
  }

  if (watchlist.length === 0) {
    return (
      <Card closeDay={null} soloMode={soloScores}>
        <div data-watchlist-empty>
          <EmptyState line="Not watching anything yet." second="Add a ticker below." />
        </div>
      </Card>
    );
  }

  // When every price is from one close, the line under the list says which, and each row's own date
  // waits in its opened row; otherwise each row keeps its date on its face.
  const priced = watchlist.filter((item) => Number.isFinite(item.currentPrice));
  const closeDay = sharedCloseDay(priced.map((item) => ({ stamp: item.priceAsOf, symbol: item.symbol, sessionDate: item.priceSessionDate, priceDay: item.priceBarDay, priceFinal: item.priceFinal })));
  const asOf = (item: Row, className?: string) =>
    Number.isFinite(item.currentPrice) ? (
      <PriceAsOf stamp={item.priceAsOf} symbol={item.symbol} sessionDate={item.priceSessionDate} priceDay={item.priceBarDay} priceFinal={item.priceFinal} source={item.priceSource} readerZone={readerZone} className={className} />
    ) : null;

  return (
    <Card closeDay={closeDay} from={priced.length > 0 ? priceSources(priced) : undefined} soloMode={soloScores} news={props.news?.notCounted}>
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
            {tableRows.map((item, place) => {
              const isOpen = open.includes(item.symbol);
              // Its place, not its name: Vercel's page speeds send an element's id.
              const detailId = `watch-detail-${place}`;
              return (
                <Fragment key={item.symbol}>
                  <tr className="font-mono text-ink-title hover:bg-line/30">
                    <td className={`${cell} font-semibold text-ink ${FIXED_KEY_CELL}`}>
                      <Link prefetch={false} href={`/tickers/${item.symbol}`} className="inline-flex items-center gap-1.5">
                        <TickerLogo symbol={item.symbol} companyName={item.companyName} size={16} />
                        {item.symbol} <ArrowUpRight size={11} />
                      </Link>
                      {newsMark(item.symbol, 'font-sans font-normal')}
                      <span className="block max-w-[11rem] whitespace-normal break-words font-sans font-normal text-ink-3">{item.companyName}</span>
                    </td>
                    <td className={cell}>
                      {item.targetBuyZone === null
                        ? `score ≥${item.targetSignalScore}`
                        : formatCurrency(item.targetBuyZone, tradeCurrency(item.symbol))}
                    </td>
                    <td className={cell}>
                      {formatCurrency(item.currentPrice, tradeCurrency(item.symbol))}
                      {Number.isFinite(item.currentPrice) && <PriceAsOf stamp={item.priceAsOf} symbol={item.symbol} sessionDate={item.priceSessionDate} priceDay={item.priceBarDay} priceFinal={item.priceFinal} source={item.priceSource} readerZone={readerZone} className="block" />}
                    </td>
                    <td className={cell}>{item.dayChangePct == null ? <span className="font-sans text-ink-3">{NO_DAY_CHANGE}</span> : <span className={toneClass(item.dayChangePct)}>{formatSignedPercent(item.dayChangePct)}</span>}</td>
                    <td className={`${cell} whitespace-normal`} data-level-gap>{levelGapText(item)}</td>
                    <td className={cell}>
                      {item.scanned === false ? '-' : <>{isKnown(item.signalScore) ? <>{item.signalScore} <span className={toneClass(item.scoreDelta)}>{changeText(item.scoreDelta, item.signalScore)}</span></> : NO_SCORE_YET} {hourly(item)}<AsOfMark open={item.scoreOpen} scoredThrough={item.scoredThrough} className="block font-sans" />{(item.alertScanScore != null || item.scanScoreOnly) && <span className="block text-xs text-ink-3">{item.scanScoreOnly ? 'Personal alert scan' : `Alert scan ${item.alertScanScore}`}</span>}</>}
                    </td>
                    <td className={cell}>
                      {item.scanned === false ? <span className="text-ink-3">Not scored yet</span> : <StatusBadge status={item.signalStatus} />}
                    </td>
                    <td className={`${cell} text-accent`}>{tableTriggerWord(item, props.soloMode)}</td>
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
                        <Detail label="Volume vs normal, x" title="Volume against its usual level. 1.0x is a normal day.">{volumeText(item.volumeRatio)}</Detail>
                      </dl>
                      {readingsLine(item, 'mt-2 whitespace-normal font-sans')}
                      {item.levelNote && <p className="mt-2 whitespace-normal font-sans text-xs leading-5 text-accent">{item.levelNote}</p>}
                      {!item.levelNote && <div className="mt-2"><Reason item={item} /></div>}
                      {item.notes && !item.watchOnly && <p className="mt-1 whitespace-normal break-words font-sans text-xs leading-5 text-ink-3">{item.notes}</p>}
                      {bell(item.symbol)}
                      {actionsFor(item)}
                    </td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      <ul data-watch-list className={props.simple ? 'px-[16px]' : 'px-[16px] md:hidden'}>
        {watchlist.map((item) => {
          const currency = tradeCurrency(item.symbol);
          const scanned = item.scanned !== false;
          const barReady = item.targetBuyZone !== null && !item.levelUnchecked && Number.isFinite(item.currentPrice) && Number.isFinite(item.distanceToTarget);
          // A met rule has no tag: the render draws none, and the opened row says it (see metWords).
          const levelTag = item.watchOnly || item.levelUnchecked || !nearPriceLevel(item) ? null : <Tag kind="caution">Near your level</Tag>;
          const ruleState = item.watchOnly || item.levelUnchecked ? null : mobileTriggerText(item, props.soloMode);
          const facts: Fact[] = [
            Number.isFinite(item.currentPrice) ? { text: formatCurrency(item.currentPrice, currency), strong: true } : { text: 'Price unavailable', tone: 'muted' },
            item.dayChangePct == null ? { text: NO_DAY_CHANGE, tone: 'muted' } : { text: `${formatSignedPercent(item.dayChangePct)} ${dayWords(item)}`, tone: moveTone(item.dayChangePct) },
          ];
          return (
            <TickerRow
              key={item.symbol}
              symbol={item.symbol}
              company={companyLine(item.companyName && item.companyName !== item.symbol ? item.companyName : null, props.groups?.[item.symbol])}
              href={`/tickers/${item.symbol}`}
              prefetch={false}
              facts={facts}
              factsJoin="space"
              factsTag={levelTag}
              score={scanned && Number.isFinite(item.signalScore) ? item.signalScore : null}
              word="inside"
              bell={bell(item.symbol)}
              below={
                <>
                  {hourly(item)}
                  {newsMark(item.symbol)}
                  {!closeDay && asOf(item, 'mt-1 block')}
                  {!item.watchOnly && barReady && (
                    <div data-level-gap>
                      <LevelBar short
                        current={item.currentPrice}
                        level={item.targetBuyZone}
                        distance={item.distanceToTarget}
                        currency={currency}
                        asOf={sourceTimeWords({ stamp: item.priceAsOf, symbol: item.symbol, priceDay: item.priceBarDay ?? item.priceSessionDate, priceFinal: item.priceFinal }) ?? 'latest price'}
                      />
                    </div>
                  )}
                </>
              }
              opened={
                <>
                  {closeDay && asOf(item, 'block')}
                  <KeyValueLine label="RSI" value={formatNumber(item.rsi)} />
                  <KeyValueLine label="MACD Histogram" value={formatNumber(item.macdHistogram, 2)} />
                  <KeyValueLine label="Volume vs normal" value={volumeText(item.volumeRatio)} />
                  {readingsLine(item, '')}
                  {scanned && (
                    <p className="font-mono text-xs text-ink-2">
                      <span className={toneClass(item.scoreDelta)}>{isKnown(item.signalScore) && isKnown(item.scoreDelta) ? `Score change ${changeText(item.scoreDelta, item.signalScore)}` : `Score: ${changeText(item.scoreDelta, item.signalScore)}`}</span>
                      <AsOfMark open={item.scoreOpen} scoredThrough={item.scoredThrough} className="block font-sans" />
                      {(item.alertScanScore != null || item.scanScoreOnly) && <span className="block text-ink-3">{item.scanScoreOnly ? 'Personal alert scan' : `Alert scan ${item.alertScanScore}`}</span>}
                    </p>
                  )}
                  {!item.watchOnly && <p className="text-xs text-ink-2">{ruleText(item)}</p>}
                  {!item.watchOnly && <p className="text-xs text-ink-2" data-level-gap>Level gap: {levelGapText(item)}</p>}
                  {ruleState && <p className="text-xs text-ink-2">{ruleState}</p>}
                  {item.levelNote && <p className="text-xs leading-5 text-accent">{item.levelNote}</p>}
                  {!item.levelNote && <Reason item={item} />}
                  {props.soloMode && item.scanned === false && <p className="text-xs text-ink-3">priced, not scored</p>}
                  {item.notes && !item.watchOnly && <p className="break-words text-xs leading-5 text-ink-3">{item.notes}</p>}
                  {actionsFor(item)}
                </>
              }
            />
          );
        })}
      </ul>
      <ul className="border-t border-line px-[16px]">
        <NewOrLasting symbols={watchlist.map((item) => item.symbol)} />
      </ul>
    </Card>
  );
}
