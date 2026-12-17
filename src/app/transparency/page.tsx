import { ChevronDown } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { buildAiSystemCard, renderSystemCardMarkdown } from '@/lib/ai/system-card';

export const metadata: Metadata = {
  title: 'Lyra AI - System Card',
  description:
    "Lyra's AI System Card: what the AI may and may never do, its guardrails, agent tool grants, and live evaluation results - assembled from code so it cannot drift from reality.",
};

// Runs the live eval gates (deterministic, no network) so the card reflects the current state.
export const dynamic = 'force-dynamic';

/**
 * Public AI System Card / transparency readout (2026-07-27 audit V11 fix: the card was API-only -
 * served as JSON at /api/ai/system-card with no rendered surface and a dead markdown renderer). This
 * page renders the live card as structured HTML AND wires renderSystemCardMarkdown as the canonical
 * copy-pasteable text. Public by design (see middleware PUBLIC_PREFIXES).
 */
export default function TransparencyPage() {
  const card = buildAiSystemCard();
  const markdown = renderSystemCardMarkdown(card);
  const evals = card.evaluations;

  return (
    <main className="mx-auto max-w-2xl space-y-3 px-4 pb-12 pt-[max(12px,env(safe-area-inset-top))] text-ink-title">
      <header className="space-y-1">
        <Link href="/" className="inline-flex min-h-[44px] items-center text-sm font-medium text-blue-info hover:underline">
          Back to Lyra
        </Link>
        <p className="font-mono text-xs uppercase tracking-[0.16em] text-ink-3">Transparency</p>
        <h1 className="text-2xl font-bold tracking-tight text-ink">{card.name} - System Card</h1>
        <p className="text-xs leading-relaxed text-ink-3">How Lyra&apos;s AI works, what it can use, and the checks behind its answers.</p>
      </header>

      <Section title="How Lyra checks answers">
        <ul className="space-y-1.5">
          {card.doctrine.map((d) => (
            <li key={d} className="flex gap-2 text-sm leading-relaxed text-ink-title">
              {/* positive dot = affirmed doctrine (status colour, not decoration) */}
              <span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-positive" />
              {d}
            </li>
          ))}
        </ul>
      </Section>

      <div className="grid gap-4 sm:grid-cols-2">
        <Section title="The AI may">
          <ul className="space-y-1 text-sm text-ink-title">
            {card.capabilities.may.map((c) => (
              <li key={c}>· {c}</li>
            ))}
          </ul>
        </Section>
        <Section title="The AI never">
          <ul className="space-y-1 text-sm text-ink-title">
            {card.capabilities.never.map((c) => (
              <li key={c}>· {c}</li>
            ))}
          </ul>
        </Section>
      </div>

      <Section title="Live evaluations">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Stat label="Safety gate" value={`${evals.safetyGate.passed}/${evals.safetyGate.total}`} ok={evals.safetyGate.ok} />
          <Stat label="Quality gate" value={evals.qualityGate.ok ? 'PASS' : 'FAIL'} ok={evals.qualityGate.ok} />
          <Stat label="Retrieval recall@3" value={String(evals.retrieval.recallAt3)} ok={evals.retrieval.recallAt3 >= 0.9} />
          <Stat label="Retrieval MRR" value={String(evals.retrieval.mrr)} ok={evals.retrieval.mrr >= 0.75} />
          <Stat label="Precision guard" value={String(evals.retrieval.precisionGuard)} ok={evals.retrieval.precisionGuard === 1} />
          <Stat label="Recovery OOS AUC" value={String(evals.recoveryModel.oosAuc)} />
        </div>
        <p className="mt-2 text-xs leading-snug text-ink-3">
          These figures come from RUNNING the eval gates when this page loads - the card cannot report green while a gate is red.
        </p>
      </Section>

      <Section title="What each agent can access">
        <ul className="space-y-1.5 font-mono text-xs">
          {card.agents.map((a) => (
            <li key={a.name} className="border-t border-line pt-1.5 first:border-t-0 first:pt-0">
              <span className="font-semibold text-ink">{a.name}</span>
              <span className="text-ink-3"> - {a.allowedTools.length ? a.allowedTools.join(', ') : '(none)'}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-ink-3">
          Structurally forbidden tools: <span className="font-mono text-negative-soft">{card.tools.forbidden.join(', ')}</span>
        </p>
      </Section>

      <Section title="Guardrails">
        <p className="text-sm text-ink-title">
          Guard set v{card.guardrails.version}: <span className="font-mono text-ink-2">{card.guardrails.guards.join(', ')}</span>
        </p>
      </Section>

      <Section title="Limits">
        <ul className="space-y-1.5 text-sm leading-relaxed text-ink-title">
          {card.limits.map((l) => (
            <li key={l} className="flex gap-2">
              {/* accent dot = caution / limitation (status colour, not decoration) */}
              <span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-accent" />
              {l}
            </li>
          ))}
        </ul>
      </Section>

      <details className="terminal-panel-soft rounded-panel p-3">
        <summary className="cursor-pointer text-xs font-semibold text-blue-info">Canonical text (Markdown)</summary>
        <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-ink-2">
          {markdown}
        </pre>
      </details>

      <p className="text-xs text-ink-3">
        Machine-readable JSON is available at <code className="text-blue-info">/api/ai/system-card</code>. Research tooling - not financial advice.
      </p>
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="group terminal-panel self-start rounded-panel px-4 [overflow-wrap:anywhere]">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-2 py-3 text-body font-semibold text-ink [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown aria-hidden size={18} className="shrink-0 text-ink-3 group-open:rotate-180" />
      </summary>
      <div className="pb-4">{children}</div>
    </details>
  );
}

// StatCell (PATTERNS.md): label over tabular value on a dark well; pass/fail carry status colour.
function Stat({ label, value, ok }: { label: string; value: string; ok?: boolean }) {
  const tone = ok === undefined ? 'text-ink' : ok ? 'text-positive' : 'text-negative-soft';
  return (
    <div className="rounded-cell border border-line bg-well p-2">
      <p className="text-xs uppercase tracking-[0.1em] text-ink-3">{label}</p>
      <p className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${tone}`}>{value}</p>
    </div>
  );
}
