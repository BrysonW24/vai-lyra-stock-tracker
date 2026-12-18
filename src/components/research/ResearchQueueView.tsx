'use client';

import { useEffect, useState } from 'react';
import { Bookmark } from 'lucide-react';
import { loadQueue, QUEUE_EVENT, removeSaved, updateNote, type SavedItem } from '@/lib/research-queue';
import { Action, HeadlineFigure, IconTile, ListCard, RowActions, SourceLine, Tag, TextAction, TickerRow } from '@/components/ScreenKit';
import { compactFieldClass, fieldLabelClass } from '@/components/ScreenKitForms';
import { companyLine } from '@/lib/group-names';
import { tradeCurrency } from '@/lib/symbols';
import { priceSinceSaved } from '@/lib/saved-price-since';
import { sharedCloseDay } from '@/lib/price-as-of';
import type { Split } from '@/lib/holding-splits';
import { formatCurrency, formatSignedNumber, formatSignedPercent, toneClass } from '@/lib/format';
import { isKnown } from '@/lib/score-words';

export interface CurrentSnapshot {
  /** null = no score yet. */
  score: number | null;
  /** null = a first scan. */
  scoreDelta: number | null;
  close: number;
  /** When the close was read. A split is counted only if it took effect by that session. */
  closeAt?: string;
  /** The exchange's session day (YYYY-MM-DD) of that close and whether the session had finished: the day every page names it by. */
  priceDay?: string | null;
  priceFinal?: boolean;
  companyName: string;
  group?: string;
  status: string;
}

/**
 * Research queue - the saved-dossier list. Reads saved items from localStorage and merges
 * them with the current signal snapshot passed from the server to show "what changed since
 * you saved it" (score + price deltas). Each item is editable (note) and removable.
 */
export function ResearchQueueView({ current }: { current: Record<string, CurrentSnapshot> }) {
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
        <SourceLine words="Tap the bookmark on any name to save it." />
      </>
    );
  }

  const rows = items.map((item) => {
    const cur = current[item.symbol];
    const scoreSince = cur && isKnown(cur.score) && item.savedScore != null && Number.isFinite(item.savedScore)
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
          return (
            <TickerRow
              key={item.symbol}
              symbol={item.symbol}
              company={companyLine(company === item.symbol ? null : company, cur?.group)}
              href={`/tickers/${item.symbol}/more?view=setup`}
              prefetch={false}
              score={cur && isKnown(cur.score) ? cur.score : undefined}
              word="inside"
              below={
                <>
                  <p className="mt-[8px] text-sub text-ink-2">
                    Since you saved it:{' '}
                    {scoreSince != null ? <span className={toneClass(scoreSince)}>score {formatSignedNumber(scoreSince, 0)}</span> : 'score n/a'}
                    {priceSince != null && <> · <span className={toneClass(priceSince)}>price {formatSignedPercent(priceSince)}</span></>}
                    {priceNotChecked && <> · <span title="Lyra could not read this name's share-split history, so the price change is hidden.">price not checked</span></>}
                  </p>
                  <p className="mt-[2px] break-words text-xs text-ink-3">Saved {day}{item.note && ` · “${item.note}”`}</p>
                </>
              }
              opened={
                <>
                  <Snapshot label={`When saved, ${day}`} symbol={item.symbol} score={item.savedScore} price={item.savedPrice} />
                  <Snapshot label={rowDay(item.symbol, cur)} symbol={item.symbol} score={cur?.score ?? undefined} price={cur?.close} />
                  {priceNotChecked && <p className="text-xs text-ink-3">Split history unavailable. A split could explain a difference between these two prices.</p>}
                  {history && history.length > 0 && priceSince != null && <p className="text-xs text-ink-3">The change accounts for share splits. Prices are shown as recorded.</p>}
                  <label className="my-1 min-w-0">
                    <span className={fieldLabelClass}>Note</span>
                    <input
                      defaultValue={item.note ?? ''}
                      placeholder="Add a note..."
                      onBlur={(e) => updateNote(item.symbol, e.target.value)}
                      className={compactFieldClass}
                    />
                  </label>
                  <RowActions>
                    <TextAction label={`Open ${item.symbol}`} href={`/tickers/${item.symbol}/more?view=setup`} />
                    <TextAction label="Open Watchlist" href="/watchlist#watch-rule" />
                    <TextAction label="Remove" ariaLabel={`Remove ${item.symbol}`} danger onClick={() => removeSaved(item.symbol)} />
                  </RowActions>
                </>
              }
            />
          );
        })}
      </ListCard>
      <SourceLine words={`Saved on this device · ${closeDay ? `Scores at the last close, ${closeDay}.` : 'Scores from the latest available scan.'}`} />
    </>
  );
}

/** The close a saved row's current figures are from, named by the same day every other page uses; "Now" when it is not a finished close. */
function rowDay(symbol: string, cur?: CurrentSnapshot): string {
  if (!cur?.closeAt) return 'Now';
  // One name's close by the same rule as the line under the list (a single price shares its own day).
  const day = sharedCloseDay([{ stamp: cur.closeAt, symbol, priceDay: cur.priceDay, priceFinal: cur.priceFinal }]);
  return day ? `Scan, ${day}` : 'Now';
}

function shortDay(stamp: string) {
  return Number.isFinite(Date.parse(stamp))
    ? new Date(stamp).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })
    : 'date unavailable';
}

function Snapshot({ label, symbol, score, price }: { label: string; symbol: string; score?: number; price?: number }) {
  const figures = [
    Number.isFinite(score) ? `score ${score}` : null,
    price && price > 0 ? formatCurrency(price, tradeCurrency(symbol)) : null,
  ].filter(Boolean);
  return (
    <p className="flex flex-wrap items-baseline justify-between gap-x-3">
      <span className="text-ink-3">{label}</span>
      <b className="break-words tabular-nums">{figures.join(' · ') || 'Unavailable'}</b>
    </p>
  );
}
