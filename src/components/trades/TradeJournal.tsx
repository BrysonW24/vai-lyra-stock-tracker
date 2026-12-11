'use client';

import { dayLabel } from '@/lib/local-day';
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
import { LOCAL_TRADE_ID_PREFIX } from '@/lib/local-trades';
import { formatSignedPercent } from '@/lib/format';
import { postSymbol } from '@/lib/request-signal';

interface Trade {
  id: string;
  symbol: string;
  created_at: string;
  /** The day the reader said they bought (YYYY-MM-DD): the day the journal names and counts from. */
  traded_on?: string;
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
const tradeAt = (trade: Trade) => (trade.traded_on ? `${trade.traded_on}T00:00:00Z` : trade.created_at);

const shortDay = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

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

function Entry({ trade, saved, onSave, onRemove }: { trade: Trade; saved?: TradeReason; onSave: (text: string) => Promise<void>; onRemove: () => Promise<void> }) {
  const [text, setText] = useState('');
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

  const title = (
    <p className="font-mono text-[11px] font-semibold text-ink">
      {trade.symbol} <span className="font-normal text-ink-3">· {trade.traded_on ? dayLabel(trade.traded_on) : shortDay(trade.created_at)}</span>
    </p>
  );

  if (!saved) {
    return (
      <li className="border-t border-line/70 py-2">
        {title}
        <div className="mt-1 flex gap-2">
          <input
            aria-label={`Your reason for the ${trade.symbol} trade`}
            className="min-w-0 flex-1 rounded-cell border border-line-strong bg-panel px-2 py-1.5 text-xs text-ink"
            maxLength={REASON_MAX}
            onChange={(event) => setText(event.target.value)}
            placeholder="Why did you buy it?"
            value={text}
          />
          <button
            type="button"
            className="rounded-cell border border-line-strong px-2.5 text-[11px] text-ink-2 disabled:opacity-40 aria-disabled:opacity-40 max-md:min-h-11 max-md:text-xs"
            disabled={busy}
            aria-disabled={!cleanReason(text)}
            aria-describedby={!cleanReason(text) ? whyId : undefined}
            onClick={() => {
              if (cleanReason(text)) void run(() => onSave(cleanReason(text)));
            }}
          >
            Save
          </button>
        </div>
        {!cleanReason(text) && (
          <p id={whyId} className="mt-1 text-xs text-ink-3">
            Write a reason to save it.
          </p>
        )}
      </li>
    );
  }

  const late = daysAfterTrade(tradeAt(trade), saved.createdAt);
  return (
    <li className="border-t border-line/70 py-2">
      {title}
      <p className="mt-1 text-xs leading-5 text-ink-title">{saved.reason}</p>
      <p className="text-[11px] leading-4 text-ink-3">
        {late > 0 ? `Written ${late} day${late === 1 ? '' : 's'} after the trade. ` : ''}
        {saved.engineScore !== null
          ? `Engine when you wrote it: score ${Math.round(saved.engineScore)}, ${(saved.engineStatus ?? 'no status').replaceAll('_', ' ')}.`
          : 'No engine reading was recorded.'}
      </p>
      <p className="text-[11px] leading-4 text-ink-2">
        {OUTCOME_DAYS.map((days) => {
          const outcome = outcomeAfter(series ?? null, tradeAt(trade), days);
          const value =
            outcome.state === 'measured'
              ? formatSignedPercent(outcome.changePct, 1)
              : outcome.state === 'not-yet'
                ? 'not there yet'
                : series === undefined
                  ? 'loading'
                  : 'no price';
          return `${days} days on: ${value}.`;
        }).join(' ')}
      </p>
      <button type="button" className="mt-1 text-[10px] text-ink-dim underline disabled:opacity-40" disabled={busy} onClick={() => run(onRemove)}>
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
    <section aria-label="Decision journal">
      <h2 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-3">Decision journal</h2>
      <p className="mt-1 text-[11px] leading-4 text-ink-3">
        Your reason for each buy, shown back with the price change 30 and 90 days later, from the close on the day you logged it. Not advice.
        {reasons && !account ? ' Saved on this device only.' : ''}
      </p>
      {error && <p role="alert" className="mt-1 text-[11px] text-negative-soft">{error}</p>}
      {reasons && (
        <ul className="mt-2">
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
    </section>
  );
}
