'use client';
import { TAP } from '@/lib/tap';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Lightbulb, Settings2 } from 'lucide-react';
import { FactSource } from '@/components/FactSource';
import { Tape } from '@/components/Tape';
import { SOURCED_FACTS, type FactCategory } from '@/lib/finance-facts';

type InsightMode = 'panel' | 'slider';

const MODE_KEY = 'lyra.insightMode.v1';
const TAPE_FACTS = SOURCED_FACTS.slice(0, 16);

export const CATEGORY_LABEL: Record<FactCategory, string> = {
  definition: 'Definition',
  history: 'History',
  mechanics: 'How it works',
  concept: 'Concept',
  au: 'Australia',
  fun: 'Fun fact',
  // Research only, never advice: a chip that said ADVICE broke that promise (row 432, V4-058).
  advice: 'Tip',
};

/**
 * Insight - a rotating finance fact, in two switchable views. Only facts that carry the page they were checked
 * against are shown, with that page as a link, the same rule as Home's tip:
 *  - panel (default): calm, readable - one fact at a time, tap the body for another.
 *  - slider: the same moving tape as Home's, at the same speed, with the same button that holds it.
 * Tap the INSIGHT letters or the small cog (top-right) to switch; the choice persists.
 * Default + first paint is the panel (deterministic, so no hydration mismatch).
 */
export function Insight() {
  const [mode, setMode] = useState<InsightMode>('panel');
  const [mounted, setMounted] = useState(false);
  const [order, setOrder] = useState<number[]>([]);
  const [pos, setPos] = useState(0);
  // The fact waits while a pointer or the keyboard is on the card, so its source link never changes under a press.
  const held = useRef(false);

  useEffect(() => {
    setMounted(true);
    try {
      const saved = window.localStorage.getItem(MODE_KEY);
      if (saved === 'slider' || saved === 'panel') setMode(saved);
    } catch {
      /* ignore */
    }
    const shuffled = SOURCED_FACTS.map((_, i) => i);
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    setOrder(shuffled);
    const id = window.setInterval(() => {
      if (!held.current) setPos((p) => p + 1);
    }, 20000);
    return () => window.clearInterval(id);
  }, []);

  const toggle = () =>
    setMode((m) => {
      const next: InsightMode = m === 'panel' ? 'slider' : 'panel';
      try {
        window.localStorage.setItem(MODE_KEY, next);
      } catch {
        /* ignore */
      }
      return next;
    });

  if (SOURCED_FACTS.length === 0) return null;

  // --- Slider view -----------------------------------------------------------
  if (mode === 'slider') {
    return (
      <Tape
        name="Insight"
        kind="facts"
        still="scroll"
        lead={
          <>
            <Lightbulb aria-hidden size={11} className="text-accent" />
            <button type="button" onClick={toggle} title="Switch to panel" className="inline-flex min-h-[44px] items-center text-xs font-semibold uppercase tracking-[0.08em] text-blue-info transition hover:text-ink">
              Insight
            </button>
            <button type="button" onClick={toggle} aria-label="Switch insight view" className={`inline-flex h-11 w-11 items-center justify-center text-ink-dim transition hover:text-ink-2 max-sm:min-w-[28px] ${TAP}`}>
              <Settings2 size={11} />
            </button>
          </>
        }
        items={TAPE_FACTS.map((f) => ({
          key: f.id,
          words: `${f.term} ${f.body} ${f.source}`,
          draw: (copy) => (
            <span aria-hidden={copy || undefined} className="inline-flex min-h-11 shrink-0 items-center gap-1 whitespace-nowrap">
              <b className="font-semibold text-ink">{f.term}</b> {f.body} <FactSource fact={f} copy={copy} />
            </span>
          ),
        }))}
      />
    );
  }

  // --- Panel view (default) --------------------------------------------------
  const fact = mounted && order.length ? SOURCED_FACTS[order[pos % order.length]] : SOURCED_FACTS[0];

  return (
    <section
      className="terminal-panel rounded-panel p-3"
      onPointerEnter={() => { held.current = true; }}
      onPointerLeave={() => { held.current = false; }}
      onFocus={() => { held.current = true; }}
      onBlur={() => { held.current = false; }}
    >
      <div className="flex items-center gap-1.5 flex-wrap">
        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-cell border border-line-strong bg-panel text-accent">
          <Lightbulb size={13} />
        </span>
        <button type="button" onClick={toggle} title="Switch to slider" className="inline-flex min-h-[44px] items-center text-xs font-semibold uppercase tracking-[0.16em] text-ink-3 transition hover:text-ink">
          Insight
        </button>
        <span className="rounded border border-line-strong bg-panel px-1.5 py-0.5 font-mono text-xs uppercase tracking-[0.1em] text-blue-info">
          {CATEGORY_LABEL[fact.category]}
        </span>
        {fact.level && (
          <span className={`rounded border px-1.5 py-0.5 font-mono text-xs uppercase tracking-[0.1em] ${
            fact.level === 'beginner' ? 'border-positive/30 bg-positive/10 text-positive' :
            fact.level === 'intermediate' ? 'border-blue-info/30 bg-blue-info/10 text-blue-info' :
            fact.level === 'advanced' ? 'border-accent/30 bg-accent/10 text-accent' :
            'border-negative/30 bg-negative/10 text-negative'
          }`}>
            {fact.level}
          </span>
        )}
        {fact.educationId ? (
          <Link
            href={`/education?module=${fact.educationId}`}
            className="ml-auto inline-flex min-h-[44px] items-center gap-0.5 font-mono text-xs text-accent hover:underline"
          >
            Learn more →
          </Link>
        ) : (
          <span className="ml-auto font-mono text-xs text-ink-3">tap for another</span>
        )}
        <button type="button" onClick={toggle} aria-label="Switch insight view" title="Switch view" className={`inline-flex h-11 w-11 items-center justify-center text-ink-dim transition hover:text-ink-2 ml-2 max-sm:min-w-[28px] ${TAP}`}>
          <Settings2 size={12} />
        </button>
      </div>
      <button type="button" onClick={() => order.length && setPos((p) => p + 1)} className="mt-2 block w-full text-left">
        <p className="text-[12px] font-semibold text-ink">{fact.term}</p>
        <p className="mt-0.5 text-xs leading-snug text-ink-2">{fact.body}</p>
      </button>
      <p className="flex flex-wrap items-center gap-x-1 text-xs text-ink-3">
        <span>Source:</span>
        <FactSource fact={fact} />
      </p>
    </section>
  );
}
