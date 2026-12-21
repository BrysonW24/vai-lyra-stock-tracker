import { getSessionUser } from '@/lib/supabase/server';
import { ListCard, PlainRow, SourceLine } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { isFounder } from '@/lib/auth/founder';
import { loadPilotGates } from '@/lib/pilot-gates/report';
import { ownerOnlyPage } from '../OwnerOnly';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Pilot gates' };

/** Longer than this, a value no longer fits beside its name on a phone. */
const LONG = 28;

/**
 * The pilot gates' current numbers (board row 316). Counts only. Founders only, and nothing of AI Ops is
 * read for anyone else (the app frame still reads its own dashboard data).
 */
export default async function PilotGatesPage() {
  const user = await getSessionUser().catch(() => null);
  if (!user || !isFounder(user.email)) return ownerOnlyPage('Pilot gates', Boolean(user));

  const gates = await loadPilotGates();
  return (
    <main className="mx-auto max-w-xl space-y-3 p-4">
      <PageHeader title="Pilot gates" sub="Where each number stands now" backHref="/ai-ops" />
      <p className="text-sub text-ink-2">No pass or fail is judged here.</p>
      {gates.map((gate) => (
        <ListCard key={gate.gate} title={`${gate.gate}. ${gate.title}`}>
          {gate.lines.map((line) => {
            const value = line.value ?? 'not enough data yet';
            // A long value (a list of message types) goes under the name, where it can wrap at 375px.
            const long = value.length > LONG;
            return <PlainRow key={line.label} name={line.label} value={long ? undefined : value} second={long ? [value, line.note].filter(Boolean).join(' · ') : line.note} />;
          })}
        </ListCard>
      ))}
      <SourceLine words="Numbers only, for the owner only: no prompts, no answers, no readers." href="/transparency" />
    </main>
  );
}
