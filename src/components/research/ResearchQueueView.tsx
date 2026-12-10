'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Bookmark, Trash2 } from 'lucide-react';
import { loadQueue, QUEUE_EVENT, removeSaved, updateNote, type SavedItem } from '@/lib/research-queue';
import { TickerLogo } from '@/components/TickerLogo';
import { priceSinceSaved } from '@/lib/saved-price-since';
import type { Split } from '@/lib/holding-splits';
import { formatSignedNumber, formatSignedPercent, relativeTime, toneClass } from '@/lib/format';

export interface CurrentSnapshot {
  score: number;
  scoreDelta: number;
  close: number;
  /** When the close was read. A split is counted only if it took effect by that session. */
  closeAt?: string;
  companyName: string;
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
        for (const [symbol, actions] of Object.entries(body?.actions ?? {})) if (actions) next[symbol] = actions.splits ?? [];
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
      <section className="terminal-panel rounded-panel p-5 text-center">
        <Bookmark className="mx-auto text-ink-dim" size={22} />
        <p className="mt-2 text-sm font-semibold text-ink">Nothing saved yet</p>
        <p className="mx-auto mt-1 max-w-sm text-xs leading-snug text-ink-3">
          Open any ticker and tap <span className="text-accent">Save</span> (the bookmark). Saved names appear here, and Lyra shows
          what has changed since you saved them - score, price, and your own notes.
        </p>
        <Link href="/radar" className="mt-2 inline-flex min-h-11 items-center px-3 text-xs font-semibold text-accent underline underline-offset-2">
          Find a name on the Radar
        </Link>
      </section>
    );
  }

  return (
    <section className="terminal-panel overflow-hidden rounded-panel">
      <div className="border-b border-line px-3 py-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-3">Saved · {items.length}</p>
        <p className="mt-0.5 font-mono text-[10px] text-ink-2">Saved ideas, and what has changed since you saved them.</p>
      </div>
      <div className="divide-y divide-line">
        {items.map((item) => {
          const cur = current[item.symbol];
          const scoreSince = cur && item.savedScore != null ? cur.score - item.savedScore : null;
          const history = splits?.[item.symbol] ?? null;
          const priceSince = cur && item.savedPrice ? priceSinceSaved(item.symbol, cur.close, item.savedPrice, item.savedAt, history, cur.closeAt) : null;
          // The split history could not be read, so a change in price may be a split. Say so; do not
          // leave the figure out without a word, and do not show one that may be wrong.
          const priceNotChecked = Boolean(cur && item.savedPrice) && splitReadEnded && history === null;
          return (
            <div key={item.symbol} className="px-3 py-2.5">
              <div className="flex items-center gap-2">
                <TickerLogo symbol={item.symbol} companyName={item.label} size={16} />
                <Link prefetch={false} href={`/tickers/${item.symbol}?view=setup`} className="font-mono text-[12px] font-semibold text-ink">
                  {item.symbol}
                </Link>
                {cur && <span className="font-mono text-[10px] text-ink-2">{cur.score}/100</span>}
                <span className="ml-auto font-mono text-[9px] text-ink-dim">saved {relativeTime(item.savedAt)}</span>
                <button
                  type="button"
                  onClick={() => removeSaved(item.symbol)}
                  aria-label={`Remove ${item.symbol}`}
                  className="text-ink-dim transition hover:text-negative"
                >
                  <Trash2 size={13} />
                </button>
              </div>

              <p className="mt-1 font-mono text-[10px] text-ink-3">
                Since saved:{' '}
                {scoreSince != null ? (
                  <span className={toneClass(scoreSince)}>score {formatSignedNumber(scoreSince, 0)}</span>
                ) : (
                  <span>score n/a</span>
                )}
                {priceSince != null && (
                  <>
                    {' · '}
                    <span className={toneClass(priceSince)}>{formatSignedPercent(priceSince)} price</span>
                  </>
                )}
                {priceNotChecked && (
                  <>
                    {' · '}
                    <span title="Lyra could not read this name's share-split history, so a change in price since you saved it might be a split. The figure is held back, not checked.">
                      price change not checked
                    </span>
                  </>
                )}
              </p>

              <input
                defaultValue={item.note ?? ''}
                placeholder="Add a note..."
                onBlur={(e) => updateNote(item.symbol, e.target.value)}
                className="mt-1.5 w-full rounded-cell border border-line bg-chrome px-2 py-1 text-[11px] text-ink-title outline-none placeholder:text-ink-dim focus:border-blue-focus/40"
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}
