import type { ReactNode } from 'react';
import { Fingerprint } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Action, EmptyState, ListCard, PlainRow, SourceLine, Tag } from '@/components/ScreenKit';
import { OpeningRow, PageHeader } from '@/components/ScreenKitForms';
import { getDashboardData } from '@/lib/data';
import { MIN_TWIN_EVENTS } from '@/lib/twin/model';
import { loadTwinReflection } from '@/lib/twin/repo';
import type { TwinPracticeTrade, TwinReflection } from '@/lib/twin/reflect';
import { formatPercent, formatWholeCurrency } from '@/lib/format';
import { dayWords, MIN_SAMPLE_FOR_CONFIDENCE } from '@/lib/track-record';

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

/** The rows drawn before "Show the rest": the largest few carry the claim, and there can be hundreds. */
const TRADES_SHOWN = 10;

/** The practice trades the comparison rests on, each with the two things it counted: its size, and a company already late. */
function TradesBehind({ trades }: { trades: TwinPracticeTrade[] }) {
  const row = (trade: TwinPracticeTrade, at: number) => (
    <PlainRow
      key={`${trade.symbol}-${at}`}
      name={trade.symbol}
      second={[trade.day ? dayWords(trade.day) : null, trade.late ? 'scaling or crowded' : null].filter(Boolean).join(' · ') || undefined}
      value={trade.size === null ? 'No size kept' : formatWholeCurrency(trade.size, trade.currency ?? 'unknown')}
      valueNote={trade.sizePct === null ? undefined : `${formatPercent(trade.sizePct)} of cash`}
    />
  );
  const rest = trades.slice(TRADES_SHOWN);
  return (
    <OpeningRow name={`${trades.length} practice ${trades.length === 1 ? 'trade' : 'trades'} behind this`} second="Largest first">
      <ul>
        {trades.slice(0, TRADES_SHOWN).map(row)}
        {rest.length > 0 && <OpeningRow name={`Show the other ${rest.length}`}><ul>{rest.map((trade, i) => row(trade, i + TRADES_SHOWN))}</ul></OpeningRow>}
      </ul>
    </OpeningRow>
  );
}

function Reflection({ twin }: { twin: TwinReflection }) {
  const { statedRisk, revealedRisk, summary, gap, factors } = twin.reconciliation;
  const reasons = [...factors, ...twin.observations.filter((line) => line !== summary && !factors.includes(line))];
  const trades = twin.practiceTrades ?? [];
  // A comparison on a handful of trades is said as one, in place of a verdict. The same 20 as the track record's.
  const early = gap !== 'insufficient-data' && trades.length > 0 && trades.length < MIN_SAMPLE_FOR_CONFIDENCE;
  const things = `${twin.interactions} ${twin.interactions === 1 ? 'thing' : 'things'}`;
  return (
    <>
      <ListCard title="What you said, and what you do">
        <PlainRow name="You said" value={statedRisk === 'unknown' ? 'Not set' : statedRisk[0].toUpperCase() + statedRisk.slice(1)} />
        <PlainRow name="You trade" value={revealedRisk === 'unknown' ? 'Not enough yet' : revealedRisk[0].toUpperCase() + revealedRisk.slice(1)} />
        <li className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b border-line py-1.5">
          <b className="text-sm font-semibold text-ink">The gap</b>
          {early ? <Tag>Early read</Tag> : GAP[gap]}
        </li>
        {trades.length > 0 && <TradesBehind trades={trades} />}
        {/* As drawn: the one-line summary under the row, and the reasons in its place once the row is open. */}
        <OpeningRow name="Why Lyra says so" preview={summary}>
          <ul className="space-y-2">
            {reasons.map((reason) => <li key={reason}>{reason}</li>)}
            <li>Lyra compares your risk answer with your practice trades.</li>
            {early && <li>Under {MIN_SAMPLE_FOR_CONFIDENCE} practice trades is an early read: one large trade can change it.</li>}
            <li>This never changes a score or places a trade.</li>
            {/* What the attention shares rest on: they can come from as few as a handful of actions. */}
            {twin.topThemes.length > 0 && <li>The attention shares come from {things} you watched or practised, recent ones counting more.</li>}
          </ul>
        </OpeningRow>
        {gap === 'bolder-than-stated' && <PlainRow name="Check your limits" second="The most in one holding, in setup" href="/onboarding?beat=capital&only=1" chevron />}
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
        </ListCard>
        <ListCard title="Signals you act on">
          {twin.stageLean && <PlainRow name="Company stage" second={STAGE[twin.stageLean]} />}
          {twin.topSignalKinds.map((kind) => (
            <PlainRow key={kind.key} name={kind.label} second={`${kind.count} ${kind.count === 1 ? 'time' : 'times'}`} />
          ))}
          {!twin.topSignalKinds.length && <li className="py-3 text-sub text-ink-3">Not enough history yet</li>}
        </ListCard>
      </div>
      {/* The label names the card for a screen reader; it is not drawn. */}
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
  // No profile on a site with accounts is one of two things: nobody is signed in, or the read failed.
  const accounts = data.mode === 'supabase';
  // Loaded only when it is needed, so a site with no accounts never touches the account client here.
  // A check that fails is treated as signed in: the page then says it could not load, not "Sign in".
  const signedIn = twin ? true : accounts
    && (await import('@/lib/supabase/server').then((server) => server.getSessionUser()).then(Boolean).catch(() => true));
  const source = data.mode === 'solo'
    ? 'Your watchlist stays on this device'
    : twin?.hasEnoughData ? 'Private to you · From your watchlist and practice trades' : 'Private to you';
  const watch = <Action href="/watchlist" className="min-h-[44px]">Add a name to watch</Action>;
  // The reading is held back under the minimum (one watch would read as "100% of your activity"); how many it has is said.
  const soFar = twin && twin.interactions > 0 ? `${twin.interactions} ${twin.interactions === 1 ? 'thing' : 'things'} so far, and it takes ${MIN_TWIN_EVENTS}.` : undefined;
  const empty: { line: string; second?: string; action: ReactNode } = twin
    ? { line: 'Lyra is still learning how you trade', second: soFar, action: watch }
    : !accounts
      ? { line: 'Trading profiles need an account', action: watch }
      : signedIn
        ? { line: 'Lyra could not load your trading profile', action: <Action href="/twin" className="min-h-[44px]">Try again</Action> }
        : { line: 'Sign in to see how you trade', action: <Action href="/auth/login" className="min-h-[44px]">Sign in</Action> };
  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-3xl space-y-3 pb-28 text-ink xl:pb-6">
        <PageHeader title="How you trade" sub="Learned from what you watch and practise" backHref="/" />
        {twin?.hasEnoughData ? <Reflection twin={twin} /> : (
          <section className="terminal-panel rounded-panel">
            <EmptyState icon={Fingerprint} group="research" line={empty.line} second={empty.second} action={empty.action} />
          </section>
        )}
        <SourceLine source={source} />
      </div>
    </AppShell>
  );
}
