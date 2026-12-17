import { getSessionUser } from '@/lib/supabase/server';
import { Sentences } from '@/components/Sentences';
import { isFounder } from '@/lib/auth/founder';
import { loadPilotGates } from '@/lib/pilot-gates/report';

export const dynamic = 'force-dynamic';

/** The pilot gates' current numbers (board row 316). Counts only. Founders only. */
export default async function PilotGatesPage() {
  const user = await getSessionUser().catch(() => null);
  if (!user || !isFounder(user.email)) {
    return (
      <main className="mx-auto max-w-md p-8 text-center">
        <h1 className="text-lg font-semibold text-ink">Pilot gates</h1>
        <p className="mt-2 text-sm text-ink-3">
          {user ? 'Only the owner can open this page.' : 'Sign in with the owner account to see the pilot gates.'}
        </p>
      </main>
    );
  }

  const gates = await loadPilotGates();
  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4">
      <header>
        <h1 className="text-lg font-semibold text-ink">Pilot gates</h1>
        <p className="text-sm text-ink-3">
          <Sentences plain headline="Where each number stands now." lines={['No pass or fail is judged here.']} />
        </p>
      </header>
      {gates.map((gate) => (
        <section key={gate.gate} className="rounded-panel border border-line p-3">
          <h2 className="text-sm font-semibold text-ink">
            {gate.gate}. {gate.title}
          </h2>
          <dl className="mt-2 space-y-2">
            {gate.lines.map((line) => (
              <div key={line.label} className="rounded-cell border border-line bg-well p-2.5">
                <dt className="text-xs text-ink-3">{line.label}</dt>
                <dd className="text-base font-semibold tabular-nums text-ink">{line.value ?? 'not enough data yet'}</dd>
                {line.note && (
                  <dd className="text-xs text-ink-3">
                    <Sentences plain headline={line.note} />
                  </dd>
                )}
              </div>
            ))}
          </dl>
        </section>
      ))}
    </main>
  );
}
