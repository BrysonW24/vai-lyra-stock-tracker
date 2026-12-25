'use client';

import { useCallback, useEffect, useId, useState } from 'react';
import {
  OUTCOME_DAYS,
  REASON_MAX,
  cleanReason,
  daysAfterTrade,
  loadDeviceReasons,
  outcomeAfter,
  readingStillApplies,
  saveDeviceReason,
  type PriceSeries,
  type TradeReason,
} from '@/lib/trade-journal';
import { savedDay } from '@/components/trades/trade-day';
import { plannedReason, savePlannedReason } from '@/lib/trade-check';
import { LOCAL_TRADE_ID_PREFIX } from '@/lib/local-trades';
import { formatSignedPercent } from '@/lib/format';
import { postSymbol } from '@/lib/request-signal';
import { ScoreLabel } from '@/components/track-record/ScoreLabel';

interface Trade {
  id: string;
  symbol: string;
  side?: string;
  created_at: string;
  /** The day saved with the trade (YYYY-MM-DD). The journal counts from it when the reader gave it. */
  traded_on?: string | null;
}

interface ReasonsResponse {
  ok: boolean;
  account?: boolean;
  owner?: string | null;
  reasons?: TradeReason[];
  saved?: TradeReason;
  error?: string;
}

/** When the trade counts from: the day the reader said, else the moment it was logged. */
function tradeAt(trade: Trade): string {
  const saved = savedDay(trade);
  return saved.kind === 'given' ? `${saved.day}T00:00:00Z` : trade.created_at;
}

async function readingNow(symbol: string): Promise<{ score: number | null; status: string | null }> {
  try {
    const data = (await (await postSymbol('/api/signals', symbol)).json()) as {
      ok?: boolean;
      signal?: { score?: number; status?: string };
    };
    if (data.ok && data.signal) return { score: data.signal.score ?? null, status: data.signal.status ?? null };
  } catch {
    /* no reading - the reason is still saved */
  }
  return { score: null, status: null };
}

/** The kit's box, tall enough for two lines: a reason is often a sentence. */
const REASON_BOX =
  'mt-[4px] block w-full min-w-0 resize-none rounded-control border border-line-strong bg-panel px-[12px] py-[10px] text-body text-ink outline-none transition placeholder:text-body focus:border-blue focus:ring-4 focus:ring-blue-tint';

function Entry({ trade, saved, onSave, onRemove }: { trade: Trade; saved?: TradeReason; onSave: (text: string) => Promise<void>; onRemove: () => Promise<void> }) {
  const [text, setText] = useState('');
  // The reason written in "Check a trade first", offered on a trade logged in the last day, to keep or change. Read
  // after mount: it is on this device. An older trade in the same name had its own reason, so it is not offered there.
  useEffect(() => {
    if (readingStillApplies(trade.created_at)) setText((now) => now || plannedReason(trade.symbol));
  }, [trade.symbol, trade.created_at]);
  const whyId = useId();
  const [busy, setBusy] = useState(false);
  const [series, setSeries] = useState<PriceSeries | null | undefined>(undefined);
  const due = !!saved && OUTCOME_DAYS.some((days) => outcomeAfter(null, tradeAt(trade), days).state !== 'not-yet');

  useEffect(() => {
    if (!due) return;
    let alive = true;
    postSymbol('/api/trades/prices', trade.symbol)
      .then((res) => res.json())
      .then((data: { series?: PriceSeries | null }) => alive && setSeries(data.series ?? null))
      .catch(() => alive && setSeries(null));
    return () => {
      alive = false;
    };
  }, [due, trade.symbol]);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
    } finally {
      setBusy(false);
    }
  };

  const title = <p className="text-sub font-semibold text-ink">Why did you {trade.side === 'sell' ? 'sell' : 'buy'} it?</p>;

  if (!saved) {
    return (
      <li>
        {title}
        <textarea
          aria-label={`Your reason for the ${trade.symbol} trade`}
          className={REASON_BOX}
          maxLength={REASON_MAX}
          onChange={(event) => setText(event.target.value)}
          placeholder="Add your reason"
          rows={2}
          value={text}
        />
        <div className="flex items-center gap-[12px]">
          <button
            type="button"
            className="min-h-11 min-w-11 text-left text-sub font-medium text-blue-info disabled:opacity-60 aria-disabled:text-ink-3"
            disabled={busy}
            aria-disabled={!cleanReason(text)}
            aria-describedby={!cleanReason(text) ? whyId : undefined}
            onClick={() => {
              if (cleanReason(text)) void run(async () => {
                await onSave(cleanReason(text));
                savePlannedReason(trade.symbol, '');
              });
            }}
          >
            Save
          </button>
          {!cleanReason(text) && (
            <p id={whyId} className="text-xs text-ink-3">
              Write a reason to save it.
            </p>
          )}
        </div>
      </li>
    );
  }

  const outcomes = OUTCOME_DAYS.map((days) => outcomeAfter(series ?? null, tradeAt(trade), days));
  // With no day given the days are counted from when it was logged, and the line says so.
  const given = savedDay(trade).kind === 'given';
  const late = daysAfterTrade(tradeAt(trade), saved.createdAt);
  return (
    <li>
      {title}
      <p className="my-1 break-words text-sub leading-5 text-ink-title">{saved.reason}</p>
      <p className="text-xs leading-4 text-ink-3">
        {late > 0 ? `Written ${late} day${late === 1 ? '' : 's'} after ${given ? 'the trade' : 'you logged it'}. ` : ''}
        {due && !given ? 'Days are counted from when you logged it. ' : ''}
        {saved.engineScore !== null
          ? `Engine when you wrote it: score ${Math.round(saved.engineScore)}, ${(saved.engineStatus ?? 'no status').replaceAll('_', ' ')}.`
          : 'No engine reading was recorded.'}
      </p>
      {due && <p className="text-xs leading-4 text-ink-2">
        {outcomes.map((outcome) => {
          const value =
            outcome.state === 'measured'
              ? formatSignedPercent(outcome.changePct, 1)
              : outcome.state === 'not-yet'
                ? 'not there yet'
                : series === undefined
                  ? 'loading'
                  : 'no price';
          return `${outcome.days} days on: ${value}.`;
        }).join(' ')}
      </p>}
      {outcomes.some((outcome) => outcome.state === 'measured') && <p className="text-xs leading-4 text-ink-3">From Yahoo Finance daily closes</p>}
      <button type="button" className="min-h-11 text-sub font-medium text-negative-soft hover:underline disabled:opacity-60" disabled={busy} onClick={() => run(onRemove)}>
        Remove reason
      </button>
    </li>
  );
}

/** Your reason for each logged buy, shown back with what the price did 30 and 90 days later. */
export function TradeJournal({ trades }: { trades: Trade[] }) {
  const [account, setAccount] = useState(false);
  const [owner, setOwner] = useState<string | null>(null);
  const [reasons, setReasons] = useState<TradeReason[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = (await (await fetch('/api/trades/reasons')).json()) as ReasonsResponse;
      if (!data.ok) throw new Error(data.error);
      const who = data.owner ?? null;
      setOwner(who);
      setAccount(!!data.account);
      setReasons([...(data.reasons ?? []), ...loadDeviceReasons(who).filter((d) => !data.reasons?.some((r) => r.tradeLogId === d.tradeLogId))]);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'Could not load your saved reasons.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const onDeviceOnly = (id: string) => !account || id.startsWith(LOCAL_TRADE_ID_PREFIX);

  const save = async (trade: Trade, text: string) => {
    setError(null);
    if (!onDeviceOnly(trade.id)) {
      const res = await fetch('/api/trades/reasons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tradeLogId: trade.id, reason: text }),
      });
      const data = (await res.json()) as ReasonsResponse;
      if (!data.ok) return setError(data.error ?? 'Could not save your reason. Try again.');
      if (data.saved) return setReasons((list) => [...(list ?? []), data.saved as TradeReason]);
    }
    const reading = readingStillApplies(tradeAt(trade)) ? await readingNow(trade.symbol) : { score: null, status: null };
    const entry = { tradeLogId: trade.id, reason: text, engineScore: reading.score, engineStatus: reading.status, createdAt: new Date().toISOString() };
    if (!saveDeviceReason(owner, trade.id, entry)) return setError('This browser would not store your reason.');
    setReasons((list) => [...(list ?? []), entry]);
  };

  const remove = async (trade: Trade) => {
    setError(null);
    if (!onDeviceOnly(trade.id)) {
      const res = await fetch('/api/trades/reasons', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tradeLogId: trade.id }),
      });
      const data = (await res.json()) as ReasonsResponse;
      if (!data.ok) return setError(data.error ?? 'Could not remove your reason. Try again.');
    }
    if (!saveDeviceReason(owner, trade.id, null)) return setError('This browser would not remove your reason.');
    setReasons((list) => (list ?? []).filter((r) => r.tradeLogId !== trade.id));
  };

  return (
    <section aria-label="Decision journal" className="rounded-control bg-ground p-[12px]">
      {error && <p role="alert" className="mt-1 text-xs text-negative-soft">{error}</p>}
      {reasons && (
        <ul>
          {trades.map((trade) => (
            <Entry
              key={trade.id}
              trade={trade}
              saved={reasons.find((r) => r.tradeLogId === trade.id)}
              onSave={(text) => save(trade, text)}
              onRemove={() => remove(trade)}
            />
          ))}
        </ul>
      )}
      {/* A reason is kept with the score at the time. Said once under the log, never on each entry. */}
      {reasons?.some((r) => r.engineScore !== null && trades.some((trade) => trade.id === r.tradeLogId)) && <ScoreLabel />}
      {/* Solo's page says this once, under the log. An account's page does not, so a reason kept here says so. */}
      {reasons && owner && !account && <p className="mt-2 text-xs leading-4 text-ink-3">Saved on this device only.</p>}
    </section>
  );
}
