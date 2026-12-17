import { Fingerprint } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Action, EmptyState, ListCard, PlainRow, SourceLine, Tag } from '@/components/ScreenKit';
import { OpeningRow, PageHeader } from '@/components/ScreenKitForms';
import { getDashboardData } from '@/lib/data';
import { loadTwinReflection } from '@/lib/twin/repo';
import type { TwinReflection } from '@/lib/twin/reflect';

export const metadata = { title: 'How you trade' };
export const dynamic = 'force-dynamic';

const GAP = {
  aligned: <Tag kind="good">In line</Tag>,
  'bolder-than-stated': <Tag kind="caution">Bolder than you said</Tag>,
  'more-cautious-than-stated': <Tag>More careful than you said</Tag>,
  'insufficient-data': <span className="rounded-full bg-well px-[10px] py-[2px] text-xs font-semibold text-ink-3">Not enough yet</span>,
};

const STAGE = {
  late: 'Scaling or crowded companies',
  early: 'Concept, funded or contracted companies',
  mixed: 'A mix of early and late stages',
};

function Reflection({ twin }: { twin: TwinReflection }) {
  const { statedRisk, revealedRisk, summary, gap, factors } = twin.reconciliation;
  const reasons = [...factors, ...twin.observations.filter((line) => line !== summary && !factors.includes(line))];
  return (
    <>
      <ListCard title="What you said, and what you do">
        <PlainRow name="You said" value={statedRisk === 'unknown' ? 'Not set' : statedRisk[0].toUpperCase() + statedRisk.slice(1)} />
        <PlainRow name="You trade" value={revealedRisk === 'unknown' ? 'Not enough yet' : revealedRisk[0].toUpperCase() + revealedRisk.slice(1)} />
        <li className="py-[10px]">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sub">
            <b className="font-semibold">The gap</b>
            {GAP[gap]}
          </div>
          <p className="mt-2 text-sub text-ink-2">{summary}</p>
        </li>
        <OpeningRow name="Why Lyra says so">
          <ul className="space-y-2">
            {reasons.map((reason) => <li key={reason}>{reason}</li>)}
            <li>Lyra compares your risk answer with your practice trades. This never changes a score or places a trade.</li>
          </ul>
        </OpeningRow>
      </ListCard>

      <div className="grid items-start gap-3 md:grid-cols-2">
        <ListCard title="Where your attention goes">
          {twin.topThemes.map(({ key, sharePct }) => (
            <li key={key} className="border-b border-line py-[12px] last:border-0">
              <div className="flex justify-between gap-3 text-sub">
                <span className="break-words font-semibold">{key}</span>
                <span className="tabular-nums">{sharePct}%</span>
              </div>
              <div className="mt-[6px] h-[6px] overflow-hidden rounded-full bg-well" aria-hidden>
                <div className="h-full rounded-full bg-blue" style={{ width: `${Math.min(100, sharePct)}%` }} />
              </div>
            </li>
          ))}
          {!twin.topThemes.length && <li className="py-3 text-sub text-ink-3">No one theme stands out yet</li>}
          {/* What the shares rest on: they can come from as few as a handful of actions. */}
          {twin.topThemes.length > 0 && (
            <li className="py-[10px] text-xs text-ink-3">
              From {twin.interactions} {twin.interactions === 1 ? 'thing' : 'things'} you watched or practised, recent ones counting more.
            </li>
          )}
        </ListCard>
        <ListCard title="Signals you act on">
          {twin.stageLean && <PlainRow name="Company stage" second={STAGE[twin.stageLean]} />}
          {twin.topSignalKinds.map((kind) => <PlainRow key={kind.key} name={kind.label} />)}
          {!twin.topSignalKinds.length && <li className="py-3 text-sub text-ink-3">Not enough history yet</li>}
        </ListCard>
      </div>
      <ListCard label="Manage your data">
        <PlainRow name="Change what you said" second="Your risk answer, in setup" href="/onboarding?beat=profile&only=1" chevron />
        <PlainRow name="Manage or delete your data" second="Account, Data and privacy" href="/account/data" chevron />
      </ListCard>
    </>
  );
}

export default async function TwinPage() {
  const data = await getDashboardData();
  const twin = await loadTwinReflection();
  const source = data.mode === 'solo'
    ? 'Your watchlist stays on this device'
    : twin?.hasEnoughData ? 'Private to you · From your watchlist and practice trades' : 'Private to you';
  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-3xl space-y-3 pb-28 text-ink xl:pb-6">
        <PageHeader title="How you trade" sub={twin ? 'Learned from what you watch and practise' : 'Watchlist and practice trades'} backHref="/" />
        {twin?.hasEnoughData ? <Reflection twin={twin} /> : (
          <section className="terminal-panel rounded-panel">
            <EmptyState
              icon={Fingerprint}
              group="research"
              line={twin
                ? twin.observations[0] ?? 'Lyra is still learning how you trade'
                : data.mode === 'solo' ? 'Trading profiles need an account'
                  : 'Your trading profile is unavailable right now.'}
              action={<Action href="/watchlist" className="min-h-[44px]">Add a name to watch</Action>}
            />
          </section>
        )}
        <SourceLine source={source} />
      </div>
    </AppShell>
  );
}
