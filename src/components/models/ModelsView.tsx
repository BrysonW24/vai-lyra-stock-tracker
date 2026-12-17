'use client';

import { championWords } from '@/lib/models/champion';
import { useState } from 'react';
import Link from 'next/link';
import { ChevronDown } from 'lucide-react';
import {
  MODEL_GROUPS,
  ROADMAP,
  EMERGING_WINNER_RAN_BLURB,
  RAN_STAGE_LABEL,
  STAGE_LABEL,
  type ModelEntry,
  type ModelStage,
  type PhaseStatus,
} from '@/lib/models/registry';
import { ModelVerdict } from '@/components/models/ModelVerdict';

/**
 * Models & methods - Lyra's model catalogue, now collapsed and visual. Each model is a scannable row
 * you tap to deep-dive: the stage chip (how far it shipped) and one-line answer are always visible,
 * and expanding reveals what it answers, where the numbers come from, and its surface. The registry
 * is the single source of truth and this view invents nothing - a reference heuristic can never pass
 * itself off as a trained model because its true stage and provenance travel with it.
 */

const STAGE_STYLE: Record<ModelStage, string> = {
  live: 'bg-positive-tint text-positive ring-1 ring-positive/30',
  'not-on': 'bg-blue-tint text-blue-info ring-1 ring-blue-info/30',
  built: 'bg-accent-tint text-accent ring-1 ring-accent/40',
  designed: 'bg-ink/10 text-ink-2',
};

const PHASE_STYLE: Record<PhaseStatus, string> = {
  done: 'bg-positive-tint text-positive',
  next: 'bg-blue-tint text-blue-info ring-1 ring-blue-info/30',
  pending: 'bg-ink/10 text-ink-3',
  ongoing: 'bg-accent-tint text-accent',
};

const PHASE_STATUS_LABEL: Record<PhaseStatus, string> = {
  done: 'Done',
  next: 'Next',
  pending: 'Pending',
  ongoing: 'Ongoing',
};

function ModelRow({ entry, ran }: { entry: ModelEntry; ran: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-xl border border-ink/8 bg-ink/[0.03] transition-colors hover:border-ink/15">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-11 w-full items-center gap-3 px-3 py-2.5 text-left"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-[13px] font-semibold text-ink-title">{entry.name}</span>
            <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${STAGE_STYLE[entry.stage]}`}>
              {ran && entry.stage === 'not-on' ? (entry.key === 'ew-m2-classifier' ? championWords().label : (RAN_STAGE_LABEL[entry.key] ?? 'Switched on')) : STAGE_LABEL[entry.stage]}
            </span>
          </div>
          {!open ? <p className="mt-0.5 truncate text-xs text-ink-3">{entry.answers}</p> : null}
        </div>
        <ChevronDown size={15} className={`shrink-0 text-ink-3 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open ? (
        <div className="border-t border-ink/5 px-3 py-3">
          <p className="text-xs uppercase tracking-wide text-ink-3">{entry.family}</p>
          {ran && entry.key === 'ew-m2-classifier' ? (
            <div className="mt-1.5 rounded-lg border border-ink/5 bg-ink/[0.03] p-2.5">
              <p className="text-[12px] leading-relaxed text-ink-title">{championWords().blurb}</p>
              <p className="mt-1 text-[12px] leading-relaxed text-ink-2">{championWords().detail}</p>
            </div>
          ) : null}
          <p className="mt-1.5 text-[13px] leading-relaxed text-ink-title">{entry.answers}</p>
          <div className="mt-3 rounded-lg border border-ink/5 bg-ink/[0.03] p-2.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-3">Where the numbers come from</p>
            <p className="mt-1 text-[12px] leading-relaxed text-ink-2">{entry.provenance}</p>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            {entry.surface ? (
              <Link
                href={entry.surface.href}
                className="inline-flex min-h-11 items-center rounded-full bg-ink/10 px-2.5 py-1 font-medium text-ink-title md:min-h-7 md:[@media(pointer:coarse)]:min-h-11 transition hover:bg-ink/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400"
              >
                Open {entry.surface.label} →
              </Link>
            ) : (
              <span className="rounded-full bg-ink/5 px-2.5 py-1 text-ink-3">No surface yet</span>
            )}
            <span className="truncate font-mono text-xs text-ink-dim" title={entry.code}>
              {entry.code}
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** `titled={false}` when the page around it already carries the name (the Model Lab's own page). */
/**
 * `engineRan`: the stored runs of this site hold a finished one, so the engine's parts are switched on
 * here. Without it they read as built and not switched on, which is true wherever no run is stored.
 */
export function ModelsView({ titled = true, engineRan = false }: { titled?: boolean; engineRan?: boolean } = {}) {
  return (
    <div className="w-full">
      <header>
        <h2 className={titled ? 'text-lg font-semibold text-ink-title' : 'sr-only'}>Models &amp; methods</h2>
        <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-ink-2">
          Every model in Lyra, with its honest status. The deterministic engine decides; models inform. Research only -
          nothing here recommends a trade or prints a price target. Tap any model to deep-dive.
        </p>
      </header>

      <div
        role="note"
        className="mt-4 rounded-2xl border border-blue-info/20 bg-blue-tint p-3 text-[12px] leading-relaxed text-blue-info"
      >
        A model earns its way to a surface: built first, then switched on and logged to an immutable ledger, and promoted
        to Live only after its track record supports it. {engineRan ? 'The Emerging Winner Engine is at the second step on this site.' : 'The Emerging Winner Engine is at the first step.'}
      </div>

      {MODEL_GROUPS.map((group) => (
        <section key={group.key} aria-labelledby={`models-${group.key}`} className="mt-6">
          <h3 id={`models-${group.key}`} className="text-sm font-semibold uppercase tracking-wide text-ink-2">
            {group.title}
          </h3>
          <p className="mt-1 max-w-3xl text-[12px] leading-relaxed text-ink-3">{engineRan && group.key === 'emerging-winner' ? EMERGING_WINNER_RAN_BLURB : group.blurb}</p>
          <div className="mt-2.5 space-y-2">
            {group.entries.map((entry) => (
              <ModelRow key={entry.key} entry={entry} ran={engineRan} />
            ))}
          </div>
        </section>
      ))}

      {/* Evidence sits directly under the catalogue (whose Model 2 entry cites these numbers) and above the roadmap. */}
      <ModelVerdict />

      <section aria-labelledby="models-roadmap" className="mt-8">
        <h3 id="models-roadmap" className="text-sm font-semibold uppercase tracking-wide text-ink-2">
          Emerging Winner Engine roadmap
        </h3>
        <p className="mt-1 max-w-3xl text-[12px] leading-relaxed text-ink-3">
          The phased build plan, stated honestly. Phase 1 is partially delivered: a survivor-biased free-data corpus now
          backs the trained classifier (real-v1); the delisted-inclusive corpus and live ledger maturation remain the
          gates.
        </p>
        <ol className="mt-3 space-y-2">
          {ROADMAP.map((p) => (
            <li
              key={p.phase}
              className="flex flex-wrap items-baseline gap-2 rounded-xl border border-ink/5 bg-ink/[0.03] px-3 py-2"
            >
              <span className="font-mono text-xs text-ink-3">Phase {p.phase}</span>
              <span className="text-[13px] font-medium text-ink-title">{p.title}</span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${PHASE_STYLE[p.status]}`}>
                {PHASE_STATUS_LABEL[p.status]}
              </span>
              <span className="basis-full text-[12px] text-ink-3 sm:basis-auto">{p.note}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
