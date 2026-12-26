'use client';

import { useEffect, useState } from 'react';
import { Bookmark } from 'lucide-react';
import { loadQueue, QUEUE_EVENT, removeSaved, updateNote, type SavedItem } from '@/lib/research-queue';
import { Action, HeadlineFigure, IconTile, ListCard, RowActions, SourceLine, Tag, TextAction, TickerRow } from '@/components/ScreenKit';
import { compactFieldClass, fieldLabelClass } from '@/components/ScreenKitForms';
import { companyLine } from '@/lib/group-names';
import { tradeCurrency } from '@/lib/symbols';
import { priceSinceSaved, splitSinceSaved } from '@/lib/saved-price-since';
import { dayLabel } from '@/lib/local-day';
import { sharedCloseDay, sourceTimeWords } from '@/lib/price-as-of';
import { moveDayWords } from '@/lib/home-words';
import type { Split } from '@/lib/holding-splits';
import type { DashboardData } from '@/types/scanner';
import { formatSharePrice, formatSignedNumber, formatSignedPercent, toneClass } from '@/lib/format';
import { howItWorks } from '@/lib/how-it-works-links';
import { isKnown } from '@/lib/score-words';
import { useWatchlistAdd } from '@/lib/use-watchlist-add';
import { ScoreLabel } from '@/components/track-record/ScoreLabel';

export interface CurrentSnapshot {
  /** null = no score yet. */
  score: number | null;
  /** null = a first scan. */
  scoreDelta: number | null;
  close: number;
  /** The latest session's move in percent. null or absent = not read, which is never shown as 0. */
  dayChangePct?: number | null;
  /** When the close was read. A split is counted only if it took effect by that session. */
  closeAt?: string;
  /** The exchange's session day (YYYY-MM-DD) of that close and whether the session had finished: the day every page names it by. */
  priceDay?: string | null;
  priceFinal?: boolean;
  /** The close the score counts to: while a session is open, the one before it. */
  scoreDay?: string | null;
  companyName: string;
  group?: string;
  status: string;
}

/**
 * Research queue - the saved-dossier list. Reads saved items from localStorage and merges
 * them with the current signal snapshot passed from the server to show "what changed since
 * you saved it" (score + price deltas). Each item is editable (note) and removable. `watchlist` is
 * the names on the account's own list, so a row knows whether it still has one to add.
 */
export function ResearchQueueView({ current, watchlist, mode }: { current: Record<string, CurrentSnapshot>; watchlist: string[]; mode: DashboardData['mode'] }) {
  const [items, setItems] = useState<SavedItem[] | null>(null);
  // Split history for the saved names, read once the list is known. Until it is, no price change is
  // shown. A name whose history could not be read is absent from the record once the read has ended.
  const [splits, setSplits] = useState<Record<string, Split[]> | null>(null);
  const [splitReadEnded, setSplitReadEnded] = useState(false);

  useEffect(() => {
    setItems(loadQueue());
    const sync = () => setItems(loadQueue());
    window.addEventListener(QUEUE_EVENT, sync);
    return () => window.removeEventListener(QUEUE_EVENT, sync);
  }, []);

  const symbolKey = items ? [...new Set(items.filter((item) => item.savedPrice).map((item) => item.symbol))].sort().join(',') : null;
  useEffect(() => {
    if (symbolKey === null) return;
    if (!symbolKey) {
      setSplits({});
      setSplitReadEnded(true);
      return;
    }
    let live = true;
    setSplitReadEnded(false);
    fetch('/api/holdings/actions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ symbols: symbolKey.split(',') }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { actions?: Record<string, { splits?: Split[] } | null> } | null) => {
        if (!live) return;
        const next: Record<string, Split[]> = {};
        for (const [symbol, actions] of Object.entries(body?.actions ?? {})) if (Array.isArray(actions?.splits)) next[symbol] = actions.splits;
        setSplits(next);
      })
      // The request itself failed: no name's history was read.
      .catch(() => live && setSplits({}))
      .finally(() => live && setSplitReadEnded(true));
    return () => {
      live = false;
    };
  }, [symbolKey]);

  if (items === null) return <div className="terminal-panel h-32 animate-pulse rounded-panel" aria-hidden />;

  if (items.length === 0) {
    return (
      <>
        <section className="terminal-panel grid justify-items-center rounded-panel p-[24px] text-center">
          <IconTile icon={Bookmark} />
          <p className="mt-[10px] text-body font-semibold text-ink">Nothing saved yet.</p>
          <p className="mt-1 text-sub text-ink-3">Save a name to see what changes after.</p>
          <Action wide href="/radar" className="mt-[16px] max-w-sm">Find a name</Action>
        </section>
        <SourceLine words="Tap the bookmark on any name to save it." href={howItWorks('watchlistPortfolio')} />
      </>
    );
  }

  const rows = items.map((item) => {
    const cur = current[item.symbol];
    // Only a score read on daily prices names its close. One with a day and one without may be on different prices.
    // Every Solo score is daily, so a save from before the day was kept still has its change there.
    const samePrices = mode === 'solo' || Boolean(cur?.scoreDay) === Boolean(item.savedScoreDay);
    const scoreSince = cur && samePrices && isKnown(cur.score) && item.savedScore != null && Number.isFinite(item.savedScore)
      ? cur.score - item.savedScore
      : null;
    return { item, cur, scoreSince };
  });
  // The scores shown come from one scan; the source line names its close when every shown name shares it.
  const closeDay = sharedCloseDay(rows.filter(({ cur }) => cur?.closeAt).map(({ item, cur }) => ({ stamp: cur?.closeAt, symbol: item.symbol, priceDay: cur?.priceDay, priceFinal: cur?.priceFinal })));
  // Never advertise a partial count when a saved score or the corresponding scan is missing.
  const improved = rows.every(({ scoreSince }) => scoreSince !== null)
    ? rows.filter(({ scoreSince }) => scoreSince !== null && scoreSince > 0).length
    : null;

  return (
    <>
      <HeadlineFigure value={String(items.length)} unit="saved" tags={improved === null ? null : <Tag kind={improved ? 'good' : 'info'}>{`${improved} improved`}</Tag>} />
      <ListCard label="Saved names">
        {rows.map(({ item, cur, scoreSince }) => {
          const history = splits?.[item.symbol] ?? null;
          const priceSince = cur && item.savedPrice ? priceSinceSaved(item.symbol, cur.close, item.savedPrice, item.savedAt, history, cur.closeAt) : null;
          const priceNotChecked = Boolean(cur && item.savedPrice) && splitReadEnded && history === null;
          const day = shortDay(item.savedAt);
          const company = cur?.companyName || item.label;
          const head = cur ? rowHead(item.symbol, cur) : null;
          return (
            <TickerRow
              key={item.symbol}
              symbol={item.symbol}
              company={companyLine(company === item.symbol ? null : company, cur?.group)}
              href={`/tickers/${item.symbol}/more?view=setup`}
              prefetch={false}
              // The row leads with the price and the day's move; the score is in the opened row.
              value={head?.price}
              sub={head?.move.text}
              subTone={head?.move.tone}
              below={
                <>
                  <p className="mt-[8px] text-sub text-ink-2">
                    Since you saved it:{' '}
                    {scoreSince != null ? <span className={toneClass(scoreSince)}>score {formatSignedNumber(scoreSince, 0)}</span> : 'score n/a'}
                    {priceSince != null && <> · <span className={toneClass(priceSince)}>price {formatSignedPercent(priceSince)}</span></>}
                    {priceNotChecked && <> · <span className="text-ink-3" title="Lyra could not read this name's share-split history, so the price change is hidden.">price not checked</span></>}
                  </p>
                  <p className="mt-[2px] break-words text-xs text-ink-3">Saved {day}{item.note && ` · “${item.note}”`}</p>
                </>
              }
              opened={
                <>
                  <Snapshot label={savedLabel(item)} symbol={item.symbol} score={item.savedScore} price={item.savedPrice} scoreDay={otherDay(item.savedScoreDay, item.savedPriceFinal)} />
                  <Snapshot label={nowLabel(item.symbol, cur, closeDay)} symbol={item.symbol} score={cur?.score ?? undefined} price={cur?.close} scoreDay={otherDay(cur?.scoreDay, cur?.priceFinal)} />
                  {priceSince != null && splitSinceSaved(item.symbol, item.savedAt, history, cur?.closeAt) && (
                    <p className="text-xs text-ink-3">A share split since then is counted in the change, not in these two prices.</p>
                  )}
                  <label className="my-1 min-w-0">
                    <span className={fieldLabelClass}>Note</span>
                    <input
                      defaultValue={item.note ?? ''}
                      placeholder="Add a note..."
                      onBlur={(e) => updateNote(item.symbol, e.target.value)}
                      className={compactFieldClass}
                    />
                  </label>
                  <SavedActions symbol={item.symbol} watching={watchlist.includes(item.symbol.toUpperCase())} mode={mode} />
                </>
              }
            />
          );
        })}
      </ListCard>
      {/* An opened row shows the score when saved and now. Said once for the list, never on each row. */}
      {items.some((item) => Number.isFinite(item.savedScore) || Number.isFinite(current[item.symbol]?.score)) && <ScoreLabel />}
      <SourceLine words={`${ON_THIS_DEVICE} ${closeDay ? `Scores at the last close, ${closeDay}, from Yahoo Finance prices.` : 'Scores from the latest available scan of Yahoo Finance prices.'}`} href={howItWorks('watchlistPortfolio')} />
    </>
  );
}

/** A row's second figure when the day's move was not read: said in words, never as +0.0%. */
export const MOVE_NOT_READ = 'Move not read';

/**
 * What a saved row leads with: the latest price and the day's move, "+1.2% today" while the session is
 * open and "-0.4% on Friday" once it has closed. A price that is not usable (none, zero, not a number)
 * is left out: the row then leads with the move alone, and never with a lone dash or "$0.00".
 */
function rowHead(symbol: string, cur: CurrentSnapshot): { price: string | undefined; move: { text: string; tone: 'up' | 'down' | 'flat' } } {
  const price = Number.isFinite(cur.close) && cur.close > 0 ? formatSharePrice(cur.close, tradeCurrency(symbol)) : undefined;
  const pct = cur.dayChangePct;
  if (typeof pct !== 'number' || !Number.isFinite(pct)) return { price, move: { text: MOVE_NOT_READ, tone: 'flat' } };
  const day = moveDayWords([{ symbol, priceDay: cur.priceDay, priceFinal: cur.priceFinal, lastUpdated: cur.closeAt }]);
  return { price, move: { text: `${formatSignedPercent(pct)} ${day}`, tone: pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat' } };
}

/** Saved is kept on the device whether or not the reader is signed in. */
const ON_THIS_DEVICE = 'Saved on this device.';

/**
 * "Now". Its close is named under the list when every name shares it, and here when they do not.
 * A price that is not at a recent close is never called Now: a name whose scan has stopped keeps an
 * old price, and it says its own time ("Fri 4 Dec close"), as a session still open does ("15:42 New York").
 */
function nowLabel(symbol: string, cur: CurrentSnapshot | undefined, listDay: string | null): string {
  // No time came with the figures, so nothing says they are today's.
  if (!cur?.closeAt) return 'Latest';
  const price = { stamp: cur.closeAt, symbol, priceDay: cur.priceDay, priceFinal: cur.priceFinal };
  // One name's close by the same rule as the line under the list (a single price shares its own day).
  const day = sharedCloseDay([price]);
  if (!day) return sourceTimeWords(price) ?? 'Latest';
  return listDay ? 'Now' : `Now, ${day}`;
}

/**
 * "When saved", with the day the price was from. The day of the tap is on the row already and can be a day later,
 * so a save from before the price's day was kept gives no day here.
 */
function savedLabel(item: SavedItem): string {
  if (!item.savedPriceDay) return 'When saved';
  const session = item.savedPriceFinal === undefined ? '' : item.savedPriceFinal ? ' close' : ' session';
  return `When saved, ${dayLabel(item.savedPriceDay)}${session}`;
}

/** The score's own close, said only beside a price from a session still open: a finished one is the score's too. */
const otherDay = (scoreDay: string | null | undefined, priceFinal: boolean | undefined) => (priceFinal === false && scoreDay ? scoreDay : undefined);

/** Open, Add to Watchlist and Remove. A name already on the list links to it instead. */
function SavedActions({ symbol, watching: onAccountList, mode }: { symbol: string; watching: boolean; mode: DashboardData['mode'] }) {
  const { watching, busy, problem, add, place, said } = useWatchlistAdd(symbol, onAccountList, mode);
  return (
    // No box of its own: it only marks where the add's button and link are, for focus to follow.
    <div ref={place} className="contents">
      <RowActions>
        <TextAction label={`Open ${symbol}`} href={`/tickers/${symbol}/more?view=setup`} />
        {watching ? <TextAction label="On Watchlist" href="/watchlist" /> : <TextAction label="Add to Watchlist" onClick={add} disabled={busy} />}
        <TextAction label="Remove" ariaLabel={`Remove ${symbol}`} danger onClick={() => removeSaved(symbol)} />
      </RowActions>
      {problem && <p role="alert" className="text-sm text-negative">{problem}</p>}
      {/* For a screen reader: the button has just become a link. Always here, so the words are heard when they arrive. */}
      <p role="status" className="sr-only">{said}</p>
    </div>
  );
}

function shortDay(stamp: string) {
  return Number.isFinite(Date.parse(stamp))
    ? new Date(stamp).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })
    : 'date unavailable';
}

function Snapshot({ label, symbol, score, price, scoreDay }: { label: string; symbol: string; score?: number; price?: number; scoreDay?: string }) {
  const figures = [
    Number.isFinite(score) ? `score ${score}${scoreDay ? ` (${dayLabel(scoreDay)} close)` : ''}` : null,
    price && price > 0 ? formatSharePrice(price, tradeCurrency(symbol)) : null,
  ].filter(Boolean);
  return (
    <p className="flex flex-wrap items-baseline justify-between gap-x-3">
      <span className="text-ink-3">{label}</span>
      <b className="break-words tabular-nums">{figures.join(' · ') || 'Unavailable'}</b>
    </p>
  );
}
