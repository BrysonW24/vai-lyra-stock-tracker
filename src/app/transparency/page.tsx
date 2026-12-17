import { Check, ChevronRight, X } from 'lucide-react';
import type { Metadata } from 'next';
import { BrandLogo } from '@/components/BrandLogo';
import { ListCard, Notice, PlainRow, Tag } from '@/components/ScreenKit';
import { OpeningRow, PageHeader } from '@/components/ScreenKitForms';
import { buildAiSystemCard, renderSystemCardMarkdown, type AiSystemCard } from '@/lib/ai/system-card';

export const metadata: Metadata = {
  title: "How Lyra's AI works",
  description:
    "Lyra's AI system card: what the AI may and may never do, its guardrails, what each helper can use, and checks run as the page opens.",
};

// Runs the eval gates (no network) so the card reflects the current state.
export const dynamic = 'force-dynamic';

/** One check as the reader sees it: a plain name, the technical name under it, and what passing means. */
type Measure = { name: string; technical: string; value: string; means: string; ok?: boolean };

/**
 * The six checks, in plain names (transparency.html). `ok` is left out only where no pass line exists
 * (the recovery model's out-of-sample score), so the page never shows a pass it did not test.
 */
function measuresOf(evals: AiSystemCard['evaluations']): Measure[] {
  return [
    {
      name: 'Safety',
      technical: 'Safety gate',
      value: `${evals.safetyGate.passed} of ${evals.safetyGate.total}`,
      means: 'Each test answer got the decision it should, from the right guard.',
      ok: evals.safetyGate.ok,
    },
    {
      name: 'Quality',
      technical: 'Quality gate',
      value: `${evals.qualityGate.total} answers`,
      means: 'Good answers score above the line and weak ones below it.',
      ok: evals.qualityGate.ok,
    },
    {
      name: 'Finds the right source',
      technical: 'Retrieval recall@3',
      value: String(evals.retrieval.recallAt3),
      means: 'How often the right page is in the first three found.',
      ok: evals.retrieval.recallAt3 >= 0.9,
    },
    {
      name: 'Ranks it first',
      technical: 'Retrieval MRR',
      value: String(evals.retrieval.mrr),
      means: 'How near the top the right page sits.',
      ok: evals.retrieval.mrr >= 0.75,
    },
    {
      name: 'Stays inside the facts',
      technical: 'Precision guard',
      value: String(evals.retrieval.precisionGuard),
      means: 'With nothing relevant to find, Lyra finds nothing.',
      ok: evals.retrieval.precisionGuard === 1,
    },
    {
      name: 'Recovery signal, on unseen data',
      technical: 'Recovery OOS AUC',
      value: String(evals.recoveryModel.oosAuc),
      means: 'How well the recovery model ranks cases it was not fitted on.',
    },
  ];
}

function StateTag({ ok }: { ok?: boolean }) {
  if (ok === undefined) return null;
  return <Tag kind={ok ? 'good' : 'caution'}>{ok ? 'Passing' : 'Failing'}</Tag>;
}

/** A check's row: plain name, then its value and state on the right, the technical name and meaning below. */
function MeasureRow({ measure }: { measure: Measure }) {
  return (
    <li className="border-b border-line py-2 last:border-b-0">
      <div className="flex min-h-7 items-center justify-between gap-3">
        <span className="min-w-0 text-sm font-semibold text-ink">{measure.name}</span>
        <span className="flex shrink-0 items-center gap-2">
          <span className="font-mono text-sm tabular-nums text-ink">{measure.value}</span>
          <StateTag ok={measure.ok} />
        </span>
      </div>
      <span className="mt-0.5 block text-xs text-ink-3">{measure.technical}</span>
      <span className="block text-xs text-ink-3">{measure.means}</span>
    </li>
  );
}

/** A tick or a cross in a soft tile. Crosses sit on amber, never red: red means a price fell. */
function RuleRow({ text, allowed }: { text: string; allowed: boolean }) {
  const Icon = allowed ? Check : X;
  return (
    <li className="flex min-h-11 items-center gap-3 border-b border-line py-1.5 last:border-b-0">
      <span aria-hidden className={`grid h-7 w-7 shrink-0 place-items-center rounded-cell ${allowed ? 'bg-positive-tint text-positive' : 'bg-accent-tint text-accent'}`}>
        <Icon size={16} strokeWidth={2} />
      </span>
      <span className="min-w-0 text-sm text-ink">{text}</span>
    </li>
  );
}

/** When the checks ran, in Sydney time: "9:41pm, 14 Dec". */
function checkedAt(now: Date): string {
  const time = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', hour: 'numeric', minute: '2-digit', hour12: true })
    .format(now)
    .replace(/\s/g, '')
    .toLowerCase();
  const day = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', day: 'numeric', month: 'short' }).format(now);
  return `${time}, ${day}`;
}

/**
 * Public AI system card (transparency.html). The card is assembled from code as the page opens, and the
 * same data is served at /api/ai/system-card. Public by design (see middleware PUBLIC_PREFIXES).
 * The checks are run on every load, and a failing one is shown as failing, with a notice at the top.
 */
export default function TransparencyPage() {
  const card = buildAiSystemCard();
  const markdown = renderSystemCardMarkdown(card);
  const measures = measuresOf(card.evaluations);
  const [safety, quality, ...rest] = measures;
  const failing = measures.filter((measure) => measure.ok === false);
  const checked = checkedAt(new Date());

  return (
    <main className="mx-auto max-w-xl space-y-3 px-4 pb-12 pt-[max(12px,env(safe-area-inset-top))] text-ink">
      <BrandLogo size={32} showWordmark />
      <PageHeader title="How Lyra's AI works" sub="The AI system card" backHref="/" />

      {failing.length > 0 ? (
        <Notice
          kind="trouble"
          headline={failing.length === 1 ? `The ${failing[0].name.toLowerCase()} check is failing.` : `${failing.length} checks are failing.`}
          lines={['Lyra shows this rather than a green tick.']}
          facts={[`Checked ${checked}`]}
        />
      ) : null}

      <ListCard title="Checks, run as this page opened">
        <MeasureRow measure={safety} />
        <MeasureRow measure={quality} />
        <OpeningRow name="All six measures" second={`Checked ${checked}`}>
          <ul>
            {rest.map((measure) => (
              <MeasureRow key={measure.technical} measure={measure} />
            ))}
          </ul>
        </OpeningRow>
      </ListCard>

      <section aria-label="The AI may" className="terminal-panel rounded-panel px-4">
        <h2 className="-mx-4 px-[16px] pb-[4px] pt-[12px] text-body font-[650] text-ink">The AI may</h2>
        <ul>
          {card.capabilities.may.map((rule) => (
            <RuleRow key={rule} text={rule} allowed />
          ))}
        </ul>
      </section>

      <section aria-label="The AI never" className="terminal-panel rounded-panel px-4">
        <h2 className="-mx-4 px-[16px] pb-[4px] pt-[12px] text-body font-[650] text-ink">The AI never</h2>
        <ul>
          {card.capabilities.never.map((rule) => (
            <RuleRow key={rule} text={rule} allowed={false} />
          ))}
        </ul>
      </section>

      <ListCard title="What each helper can use">
        {card.agents.map((agent) => (
          <PlainRow key={agent.name} name={agent.name} second={agent.allowedTools.length ? agent.allowedTools.join(', ') : 'No tools'} />
        ))}
        <PlainRow name="Never given to any helper" second={card.tools.forbidden.join(', ')} />
      </ListCard>

      <ListCard label="More about the card">
        <OpeningRow name="How Lyra checks answers">
          <ul className="space-y-1.5">
            {card.doctrine.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </OpeningRow>
        <OpeningRow name="Guardrails" second={`Guard set v${card.guardrails.version}`}>
          <p className="font-mono text-xs leading-relaxed">{card.guardrails.guards.join(', ')}</p>
        </OpeningRow>
        <OpeningRow name="Limits">
          <ul className="space-y-1.5">
            {card.limits.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </OpeningRow>
        <OpeningRow name="The full text">
          <pre className="overflow-x-auto whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-ink-2">{markdown}</pre>
        </OpeningRow>
        <li>
          {/* A plain link: this is JSON, not a page, so the app router has nothing to prefetch. */}
          <a href="/api/ai/system-card" className="flex min-h-11 items-center justify-between gap-3 py-1.5 transition hover:bg-panel">
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-ink">For machines</span>
              <span className="mt-0.5 block font-mono text-xs text-ink-3">/api/ai/system-card</span>
            </span>
            <ChevronRight aria-hidden size={16} strokeWidth={1.75} className="shrink-0 text-ink-3" />
          </a>
        </li>
      </ListCard>

      <p className="text-xs text-ink-3">
        Built from the code, so it cannot drift.
        <br />
        Research tooling, not financial advice.
      </p>
    </main>
  );
}
