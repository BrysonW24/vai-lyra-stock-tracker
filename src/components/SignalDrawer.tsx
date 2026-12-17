'use client';

import { AsOfMark } from '@/components/tickers/AsOfMark';
import { SessionOpenNote } from '@/components/tickers/SessionOpenNote';
import { missingLine } from '@/lib/reading-words';
import { risingNote } from '@/lib/prime-setups';
import Link from 'next/link';
import { TrackRecordLink } from '@/components/track-record/TrackRecordLink';
import { bumpAiUsage } from '@/lib/usage-store';
import { useCallback, useEffect, useState } from 'react';
import { ArrowUpRight, LineChart, Sparkles } from 'lucide-react';
import type { SignalRow } from '@/types/scanner';
import { AiGeneratedLabel } from '@/components/AiGeneratedLabel';
import { TradingViewChart } from '@/components/TradingViewChart';
import { DetailDrawer } from '@/components/DetailDrawer';
import { StatusBadge } from '@/components/StatusBadge';
import { TickerLogo } from '@/components/TickerLogo';
import { loadAi } from '@/lib/account';
import { buildScoreBreakdown } from '@/lib/score-breakdown';
import { formatNumber, formatPercent, formatSignedPercent, toneClass, trendArrow } from '@/lib/format';
import { postSymbol } from '@/lib/request-signal';
import { stateLabel } from '@/lib/portfolio-actions';
import { actionStateFacts } from '@/lib/action-state-facts';
import { useDirectCalls } from '@/components/DirectCalls';
import { RsiFigureSource } from '@/components/RsiFigureSource';
import { SignalFigureSource } from '@/components/SignalFigureSource';
import { MacdFigureSource } from '@/components/MacdFigureSource';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { changeText, isKnown, NO_SCORE_YET } from '@/lib/score-words';

// Plain-English "what is this" for the metrics that drive the score.
const HELP = {
  score: 'A 0-100 oversold-recovery score built from RSI, MACD, price location, trend and volume. Higher = a more beaten-down name showing an early turn (RSI in the reset band, a still-negative-but-improving MACD histogram, price near its 60-day low) - a dip catch, not buying strength. Research, not advice.',
  rsi: 'RSI (0-100): how hard the stock has been bought or sold lately. Low and turning up can mean it is recovering; very high can mean it has run hot.',
  macd: 'MACD histogram: recent momentum vs the slightly longer trend. Shrinking toward zero / turning up means selling pressure is easing - an early turn signal.',
  volume: 'Volume vs its own average. Above 1x means heavier-than-usual participation confirming the move.',
};

function Bar({ label, value, max, pct }: { label: string; value: number | null; max: number; pct: number }) {
  return (
    <div>
      <div className="flex items-center justify-between font-mono text-[10px] max-md:text-xs text-ink-3">
        <span>{label}</span>
        <span className="text-ink-title">{value ?? '-'}/{max}</span>
      </div>
      <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-line">
        <div className="h-full rounded-full bg-gradient-to-r from-blue-deep to-positive" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

interface FreshSignal {
  asOf: string;
  signal: Partial<SignalRow>;
  outcome: { summary: string; sampleSize: number; source: 'live' | 'sample' } | null;
}

/**
 * Optional AI phrasing of the open signal. Grounding is server-owned (the route
 * recomputes the signal deterministically from the symbol alone), so this can never
 * show a number the engine did not produce. Renders nothing when AI is unavailable.
 *
 * It asks by itself, when the drawer opens, only when somebody is paying for the answer - the
 * reader's own key, or a hosted entitlement. The FREE model is a daily allowance shared by
 * everyone, so it is never spent on a drawer opening: the route answers `on_request`, and this
 * shows a button instead. Only the ticker is sent - nothing about the reader.
 */
function SignalAiNarration({ symbol }: { symbol: string }) {
  const [text, setText] = useState<string | null>(null);
  const [phase, setPhase] = useState<'idle' | 'loading' | 'offer' | 'unavailable'>('idle');

  const request = useCallback(
    (asked: boolean, isCancelled: () => boolean = () => false) => {
      if (asked) setPhase('loading');
      bumpAiUsage();
      fetch('/api/ai/explain-signal', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ symbol, ai: loadAi(), asked }),
      })
        .then((res) => res.json())
        .then((data: { ok?: boolean; text?: string; reason?: string }) => {
          if (isCancelled()) return;
          if (data?.ok && data.text) {
            setText(data.text);
            setPhase('idle');
          } else if (!asked && data?.reason === 'on_request') {
            setPhase('offer');
          } else {
            // A tap that got nothing says so; an automatic call that got nothing stays silent.
            setPhase(asked ? 'unavailable' : 'idle');
          }
        })
        .catch(() => {
          if (!isCancelled()) setPhase(asked ? 'unavailable' : 'idle');
        });
    },
    [symbol],
  );

  useEffect(() => {
    setText(null);
    setPhase('idle');
    const ai = loadAi();
    const hasKey = !!ai.apiKey?.trim();
    const serverBacked = ai.provider === 'openai' || ai.provider === 'google';
    if (!hasKey && !serverBacked) return;

    let cancelled = false;
    request(false, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [request]);

  if (text) {
    return (
      <div className="rounded-cell border border-accent-border/60 bg-accent-tint/60 p-2.5">
        <AiGeneratedLabel size={11} />
        <p className="mt-1 text-[11px] max-md:text-xs leading-snug text-ink-title">{text}</p>
      </div>
    );
  }
  if (phase === 'loading') {
    return <p className="rounded-cell border border-line p-2.5 text-[11px] max-md:text-xs text-ink-3">Writing a plain-English read of this setup…</p>;
  }
  if (phase === 'offer') {
    return (
      <button
        type="button"
        onClick={() => request(true)}
        className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-cell border border-pending/40 bg-blue-tint px-3 text-[11px] max-md:text-xs font-semibold text-pending transition hover:bg-blue-deep/25"
      >
        <Sparkles size={12} /> Explain this setup in plain English
      </button>
    );
  }
  if (phase === 'unavailable') {
    return <p className="rounded-cell border border-line p-2.5 text-[11px] max-md:text-xs text-ink-3">No free answer is available right now - the figures here are the read.</p>;
  }
  return null;
}

/**
 * Signal explainer drawer - tap a row to learn what the Score / RSI / MACD / Volume
 * actually mean for this stock, the component breakdown, the plain-English read, why the
 * setup fired, and what is still missing. Built on the reusable DetailDrawer.
 *
 * On open it refetches its ONE symbol from /api/signals (ticker in the body) so a drawer opened
 * minutes after page load shows current engine numbers, plus how similar past setups
 * actually resolved - falling back silently to the page-load snapshot.
 */
export function SignalDrawer({ signal: snapshot, onClose, solo = !isSupabaseConfigured() }: { signal: SignalRow | null; onClose: () => void; solo?: boolean }) {
  const direct = useDirectCalls();
  const symbol = snapshot?.symbol ?? null;
  const [fresh, setFresh] = useState<FreshSignal | null>(null);

  useEffect(() => {
    setFresh(null);
    if (!symbol) return;
    let cancelled = false;
    postSymbol('/api/signals', symbol)
      .then((res) => res.json())
      .then((data: { ok?: boolean } & Partial<FreshSignal>) => {
        if (!cancelled && data?.ok && data.signal && data.asOf) {
          setFresh({ asOf: data.asOf, signal: data.signal, outcome: data.outcome ?? null });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [symbol]);

  if (!snapshot) return null;

  const signal: SignalRow = fresh?.signal?.symbol === snapshot.symbol
    ? { ...snapshot, ...fresh.signal, priceBehind: fresh.signal.priceBehind, scoredThrough: fresh.signal.scoredThrough }
    : snapshot;
  const b = signal.scoreBreakdown;

  // Quick actions - the full interactive chart + the ticker page. Rendered both at the top (so a
  // strong setup opens straight to "see the chart") and beside the embedded chart at the bottom.
  // Not prefetched: that would put the ticker in a web address on opening, before any click.
  const actionLinks = (
    <div className="flex flex-wrap gap-2">
      <Link
        href={`/tickers/${signal.symbol}?view=setup`}
        prefetch={false}
        className="inline-flex items-center gap-1.5 rounded-cell border border-blue-deep bg-blue-tint px-3 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-pending transition hover:bg-blue-deep/30"
      >
        <LineChart size={13} /> Full setup chart
      </Link>
      <Link
        href={`/tickers/${signal.symbol}`}
        prefetch={false}
        className="inline-flex items-center gap-1 rounded-cell border border-line-strong bg-panel px-3 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-ink-2 transition hover:text-ink"
      >
        Open {signal.symbol} <ArrowUpRight size={12} />
      </Link>
    </div>
  );

  return (
    <DetailDrawer
      open={!!signal}
      onClose={onClose}
      title={`${signal.symbol} · ${isKnown(signal.score) ? `${signal.score}/100` : NO_SCORE_YET}`}
      subtitle={signal.companyName}
      badge={
        <span className="mb-1 inline-flex flex-wrap items-center gap-1.5">
          <TickerLogo symbol={signal.symbol} companyName={signal.companyName} size={16} />
          <StatusBadge status={signal.status} signal={signal} />
          <span className={`font-mono text-[11px] max-md:text-xs ${toneClass(signal.scoreDelta)}`}>{changeText(signal.scoreDelta, signal.score)}</span>
          <AsOfMark open={signal.priceFinal === false} scoredThrough={signal.scoredThrough} />
          <SignalFigureSource id="A25" signal={signal} solo={solo} />
        </span>
      }
    >
      <p className="text-[11px] max-md:text-xs leading-snug text-ink-2">{HELP.score}</p>
      {risingNote(signal) && <p className="text-xs leading-snug text-ink-2">{risingNote(signal)}</p>}

      <p className="font-mono text-[10px] max-md:text-xs text-ink-dim">
        {fresh
          ? `Refreshed ${new Date(fresh.asOf).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} - ${signal.priceFinal === false ? "price from the open session" : "latest engine read"}`
          : 'Read on last page load. Checking for an update…'}
      </p>

      <SessionOpenNote open={signal.priceFinal === false} behind={signal.priceBehind === true} scoredThrough={signal.scoredThrough} />

      {/* Quick actions up top so a strong setup opens straight into the chart / ticker page. */}
      {actionLinks}

      {/* Score component breakdown - point contribution per factor (value / max),
          shared with the ticker page via buildScoreBreakdown so they never drift.
          NOT the raw indicator readings - those are in the section below. */}
      <div className="space-y-2 rounded-cell border border-line-strong bg-panel p-3">
        <p className="text-[10px] max-md:text-xs font-semibold uppercase tracking-[0.14em] text-ink-3">What makes the score</p>
        <p className="-mt-1 text-[10px] max-md:text-xs leading-snug text-ink-dim">
          {isKnown(signal.score)
            ? `Points each factor added, out of its max - they sum to the ${signal.score} score. RSI, MACD and volume are below.`
            : 'No score yet - RSI, MACD and volume are below.'}
        </p>
        {buildScoreBreakdown(b).map((c) => (
          <Bar key={c.label} label={c.label} value={c.value} max={c.max} pct={c.pct} />
        ))}
      </div>

      {/* Live metric values + plain-English help */}
      <div className="space-y-2">
        {[
          { k: 'RSI', v: `${formatNumber(signal.rsi)} ${trendArrow(signal.rsiDelta)}`, help: HELP.rsi },
          { k: 'MACD hist', v: `${formatNumber(signal.macdHistogram, 2)} ${trendArrow(signal.histDelta)}`, help: HELP.macd },
          { k: 'Volume', v: `${formatNumber(signal.volumeRatio, 2)}x`, help: HELP.volume },
        ].map((m) => (
          <div key={m.k} className="rounded-cell border border-line-strong bg-panel p-2.5">
            <div className="flex items-center justify-between font-mono text-xs">
              <span className="text-ink-3">{m.k}</span>
              <span className="inline-flex items-center gap-1 text-ink">
                {m.v}
                {m.k === 'RSI' && <RsiFigureSource signal={signal} solo={solo} />}
                {m.k === 'Volume' && <SignalFigureSource id="A10" signal={signal} solo={solo} />}
                {m.k === 'MACD hist' && <MacdFigureSource signal={signal} solo={solo} />}
              </span>
            </div>
            <p className="mt-1 text-[11px] max-md:text-xs leading-snug text-ink-2">{m.help}</p>
          </div>
        ))}
        <div className="rounded-cell border border-line-strong bg-panel p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-1 font-mono text-xs">
            <span className="text-ink-3">60-period low distance</span>
            <span className="inline-flex items-center gap-1 text-ink">{formatPercent(signal.distanceFromLow)} <SignalFigureSource id="A11" signal={signal} solo={solo} /></span>
          </div>
          <p className="mt-1 text-[11px] max-md:text-xs leading-snug text-ink-2">How far the price is above the lowest low in the scored bars.</p>
        </div>
        <div className="rounded-cell border border-line-strong bg-panel p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-1 font-mono text-xs">
            <span className="text-ink-3">Price vs moving averages</span>
            <SignalFigureSource id="A12" signal={signal} solo={solo} />
          </div>
          <p className="mt-1 font-mono text-xs text-ink-2">20: {formatSignedPercent(signal.priceVsSma20)} · 50: {formatSignedPercent(signal.priceVsSma50)} · 200: {formatSignedPercent(signal.priceVsSma200)}</p>
        </div>
      </div>

      {/* Plain-English read */}
      <div>
        <p className="mb-1 text-[10px] max-md:text-xs font-semibold uppercase tracking-[0.14em] text-ink-3">The read</p>
        <div className="space-y-1.5 text-[11px] max-md:text-xs leading-snug text-ink-title">
          <p>{signal.summary.rsi}</p>
          <p>{signal.summary.macd}</p>
          <p>{signal.summary.volume}</p>
          <p>{signal.summary.trend}</p>
        </div>
      </div>

      <SignalAiNarration symbol={signal.symbol} />

      {/* Why it fired / what's missing / risks */}
      {signal.explanation.triggeredBecause.length > 0 && (
        <div>
          <p className="mb-1 text-[10px] max-md:text-xs font-semibold uppercase tracking-[0.14em] text-positive">Why this setup</p>
          <ul className="space-y-1 text-[11px] max-md:text-xs leading-snug text-ink-title">
            {signal.explanation.triggeredBecause.map((t) => (
              <li key={t} className="flex gap-1.5"><span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-positive" />{t}</li>
            ))}
          </ul>
        </div>
      )}
      {signal.explanation.missingConfirmation.length > 0 && (
        <div>
          <p className="mb-1 text-[10px] max-md:text-xs font-semibold uppercase tracking-[0.14em] text-accent">Still missing</p>
          <ul className="space-y-1 text-[11px] max-md:text-xs leading-snug text-ink-title">
            {signal.explanation.missingConfirmation.map((line) => missingLine(line, signal)).map((t) => (
              <li key={t} className="flex gap-1.5"><span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-accent" />{t}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="rounded-cell border border-line-strong bg-panel px-3 py-2 text-xs">
        <div className="flex items-center justify-between gap-2 font-mono">
          <span className="text-ink-3">Action state</span>
          <span className="text-accent">{stateLabel(signal.actionState, direct)}</span>
        </div>
        <p className="mt-1.5 leading-snug text-ink-2">
          {signal.symbol}: scanner state {actionStateFacts(signal).status}; score {actionStateFacts(signal).score}; reported change {actionStateFacts(signal).change}.
          The Action word follows this scanner state. Use the reading with your own rules; it is research, not personal advice.
        </p>
      </div>

      {/* How similar setups resolved - live rows are engine-measured, sample rows are illustrative; the badge says which. */}
      {fresh?.outcome && (
        <div className="rounded-cell border border-line-strong bg-panel p-2.5">
          <div className="flex items-center justify-between">
            <p className="text-[10px] max-md:text-xs font-semibold uppercase tracking-[0.14em] text-ink-3">How setups like this resolved</p>
            <span className="font-mono text-[9px] max-md:text-xs uppercase tracking-[0.1em] text-ink-dim">
              {fresh.outcome.source === 'live' ? 'measured history' : 'sample data'}
            </span>
          </div>
          <p className="mt-1 text-[11px] max-md:text-xs leading-snug text-ink-title">{fresh.outcome.summary}</p>
          <p className="mt-1 text-[10px] max-md:text-xs leading-snug text-ink-dim">Past resolution is not a prediction. Research, not advice.</p>
        </div>
      )}

      {/* The age is already in the sentence above when there is one. */}
      <TrackRecordLink age={false} />

      {/* The chart itself, embedded - the essentials (candles + BB / RSI / MACD), the same
          full-setup studies the ?view=setup page opens with. So you can inspect the setup
          without leaving the drawer; the links open the full interactive version. */}
      <div>
        <p className="mb-1 text-[10px] max-md:text-xs font-semibold uppercase tracking-[0.14em] text-ink-3">Setup chart</p>
        <div className="overflow-hidden rounded-cell border border-line-strong">
          <TradingViewChart
            symbol={signal.symbol}
            exchange={signal.exchange ?? null}
            active={signal.tickerActive}
            companyName={signal.companyName}
            compact
            indicators={{ bb: true, rsi: true, macd: true }}
          />
        </div>
      </div>

      {actionLinks}
    </DetailDrawer>
  );
}
