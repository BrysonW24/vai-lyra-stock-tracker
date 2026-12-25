'use client';

import { useEffect, useState } from 'react';
import { loadAi } from '@/lib/account';
import { aiFailureMessage, normaliseAiFailureReason } from '@/lib/ai/failures';
import { bumpAiUsage } from '@/lib/usage-store';
import { LocalTime } from '@/components/LocalTime';

interface Summary {
  summary: string;
  keyPoints: string[];
  citations: string[];
  confidence: string;
}

/** Read the research agent's reply defensively: the route returns whatever the schema-checked agent produced. */
export function readSummary(result: unknown): Summary | null {
  if (!result || typeof result !== 'object') return null;
  const r = result as Record<string, unknown>;
  if (typeof r.summary !== 'string' || !r.summary.trim()) return null;
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim().length > 0) : []);
  return { summary: r.summary, keyPoints: list(r.keyPoints), citations: list(r.citations), confidence: typeof r.confidence === 'string' ? r.confidence : '' };
}

const WHY: Record<string, string> = {
  no_key: 'This needs an AI key or the free model. Add one in Settings, then try again.',
  no_evidence: 'There is nothing in the evidence library about this name yet, so there is nothing to summarise.',
  refused: 'That could not be answered.',
};
/** Where a written summary is kept for the visit, per name. */
const KEPT = 'lyra.researchSummary.v1.';
/** When a kept summary was written. One kept without a time gives null, never a guessed one. */
function readWrittenAt(kept: unknown): string | null {
  const at = kept && typeof kept === 'object' ? (kept as { writtenAt?: unknown }).writtenAt : null;
  return typeof at === 'string' && Number.isFinite(Date.parse(at)) ? at : null;
}

const TRY_AGAIN = "Couldn't write a summary just now. Try again in a moment.";

/**
 * Why there is no summary, in words. The agent answers with a code: its own (above), or the model
 * layer's (the free models are busy, this reader's free share is used, the answer failed Lyra's
 * checks), which the shared failure copy already words.
 */
export function summaryFailureText(code: string | undefined): string {
  if (code && WHY[code]) return WHY[code];
  const known = normaliseAiFailureReason(code);
  return known === code && known !== 'error' ? aiFailureMessage(known) : TRY_AGAIN;
}

/**
 * A research summary on the ticker page, from the cited-evidence agent behind /api/ai/agent. It runs only when the reader
 * asks - never on page load - and shows the sources it used. Research only: the engine decides, the agent explains.
 */
export function ResearchSummary({ symbol }: { symbol: string }) {
  const [phase, setPhase] = useState<'idle' | 'loading' | 'done' | 'failed'>('idle');
  const [summary, setSummary] = useState<Summary | null>(null);
  const [writtenAt, setWrittenAt] = useState<string | null>(null);
  const [why, setWhy] = useState('');

  // Opening or shutting another row on the More about screen redraws the page, and shutting this row removes
  // it: a summary already written is kept for the visit, so it is neither lost nor paid for twice.
  useEffect(() => {
    try {
      const stored: unknown = JSON.parse(window.sessionStorage.getItem(KEPT + symbol) ?? 'null');
      const kept = readSummary(stored);
      if (kept) {
        setSummary(kept);
        setWrittenAt(readWrittenAt(stored));
        setPhase('done');
      }
    } catch {
      /* nothing kept, or storage is off */
    }
  }, [symbol]);

  const ask = () => {
    setPhase('loading');
    bumpAiUsage();
    fetch('/api/ai/agent', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ agent: 'research_analyst', symbol, ai: loadAi() }),
    })
      .then((res) => res.json())
      .then((data: { ok?: boolean; result?: unknown; reason?: string; error?: string }) => {
        const read = data?.ok ? readSummary(data.result) : null;
        if (read) {
          const at = new Date().toISOString();
          setSummary(read);
          setWrittenAt(at);
          setPhase('done');
          try {
            window.sessionStorage.setItem(KEPT + symbol, JSON.stringify({ ...read, writtenAt: at }));
          } catch {
            /* storage is off: the summary still shows */
          }
        } else {
          setWhy(summaryFailureText(data?.reason ?? data?.error));
          setPhase('failed');
        }
      })
      .catch(() => {
        setWhy(TRY_AGAIN);
        setPhase('failed');
      });
  };

  return (
    <section aria-label={`Research summary for ${symbol}`} className="terminal-panel rounded-panel p-4">
      <h2 className="text-sm font-semibold text-ink-title">Research summary</h2>
      <p className="mt-1 text-xs leading-snug text-ink-3">A short, sourced read of the evidence Lyra holds on {symbol}. Research, not advice.</p>
      {phase !== 'done' && (
        <button type="button" onClick={ask} disabled={phase === 'loading'} className="mt-2 inline-flex min-h-[44px] items-center rounded-cell border border-pending/40 bg-blue-tint px-4 text-sm font-semibold text-pending disabled:opacity-50">
          {phase === 'loading' ? 'Reading the evidence...' : 'Summarise the evidence'}
        </button>
      )}
      {phase === 'failed' && <p role="status" className="mt-2 text-xs text-ink-3">{why}</p>}
      {phase === 'done' && summary && (
        <div className="mt-2 space-y-2 text-sm leading-relaxed text-ink-title">
          <p>{summary.summary}</p>
          {summary.keyPoints.length > 0 && (
            <ul className="list-disc space-y-1 pl-5 text-xs text-ink-2">
              {summary.keyPoints.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          )}
          {summary.citations.length > 0 && <p className="text-xs text-ink-3">Sources: {summary.citations.join(', ')}</p>}
          {summary.confidence && <p className="text-xs text-ink-3">Confidence: {summary.confidence}</p>}
          {/* When the words were written, not the day of the figures in them. */}
          {writtenAt && <p className="text-xs text-ink-3">Written at <LocalTime iso={writtenAt} /></p>}
        </div>
      )}
    </section>
  );
}
