import { PieChart } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { LastGood } from '@/components/LastGood';
import { Action, EmptyState, GroupLabel, Notice, SourceLine } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { TryAgain } from '@/components/TryAgain';
import { WorldWall } from '@/components/world-today/WorldWall';
import { getDashboardData } from '@/lib/data';
import { dayLabel, localDayIso } from '@/lib/local-day';
import { readWorldToday, isFull } from '@/lib/world-today/read';
import { CHARTS } from '@/lib/world-today/registry';
import { closesTo, nextRead, sourcesDown, worldOf } from '@/lib/world-today/world';

const TITLE = 'The world today';
export const metadata = { title: TITLE, description: "The world's markets by direction, from each day's closes: shares, commodities, currencies, bonds and Australia." };

export const dynamic = 'force-dynamic';

/** The closing day, and on a laptop, which has no "charts changed" row, how many changed before it. */
const withCount = (closes: string, changed: number) =>
  changed === 0 ? closes : (
    <>
      <span className="xl:hidden">{closes}</span>
      <span className="hidden xl:inline">{`${changed} ${changed === 1 ? 'chart' : 'charts'} changed · ${closes.replace(/^C/, 'c')}`}</span>
    </>
  );

/** Calendar days without a new run before the page says so: more than a long weekend. */
const QUIET_DAYS = 5;

export default async function WorldPage() {
  const now = new Date();
  const [data, read] = await Promise.all([getDashboardData(), readWorldToday(now.getTime())]);
  const today = localDayIso(now);
  const run = read.status === 'ok' ? read.full : null;
  const world = run && worldOf(run);
  const latest = read.status === 'ok' ? read.latest.summary : null;
  const few = latest !== null && !isFull(latest);
  const old = read.status === 'ok' && read.old === true;
  const quiet = !old && latest !== null && Date.parse(today) - Date.parse(latest.as_of) >= QUIET_DAYS * 86_400_000;
  const down = latest && sourcesDown(latest);
  const sunday = new Date(`${today}T12:00:00Z`).getUTCDay() === 0;
  const closes = run && `Closes to ${dayLabel(closesTo(run))}`;
  const next = run && !quiet && !old ? nextRead(now) : null;
  const sub = read.status === 'failed' ? 'Could not load' : few ? dayLabel(latest.as_of) : closes ? (sunday ? `${dayLabel(today)} · markets closed` : withCount(closes, world?.changed.charts ?? 0)) : `${CHARTS.length} charts`;
  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-3xl space-y-[12px] pb-28 xl:max-w-[1160px] xl:pb-6">
        <PageHeader title={TITLE} sub={sub} backFallback="/" />
        {read.status === 'failed' ? (
          <>
            <Notice kind="trouble" headline="The charts did not load" lines={['Nothing is shown in their place.']} />
            <TryAgain />
          </>
        ) : null}
        {read.status === 'none' || read.status === 'empty' ? (
          <section className="terminal-panel rounded-card">
            <EmptyState
              icon={PieChart}
              group="research"
              line={read.status === 'none' ? 'No market charts here' : 'The first read is on its way'}
              second={read.status === 'none' ? 'Daily market prices are not connected here.' : undefined}
              action={<Action quiet href="/charts">Open Charts</Action>}
            />
          </section>
        ) : null}
        {old && latest ? <LastGood headline="The newest charts did not load" day={dayLabel(run ? closesTo(run) : latest.as_of)} /> : null}
        {few ? <Notice kind="caution" headline={`Only ${latest.current} of ${latest.charts} charts arrived`} lines={['Too few for a fair picture.', ...(down ? [down] : []), ...(world ? ['The last full read is below.'] : [])]} /> : null}
        {few && run ? <GroupLabel>{`${dayLabel(closesTo(run))} · ${run.summary.current} of ${run.summary.charts} charts`}</GroupLabel> : null}
        {down && !few ? <Notice kind="caution" headline="Some charts are missing" lines={[down]} /> : null}
        {quiet && run ? <Notice kind="caution" headline="Waiting on a newer read" lines={[`The last one closes to ${dayLabel(closesTo(run))}.`]} /> : null}
        {next ? <p className="text-small text-ink-3">{sunday && !few ? `${closes}. ${next}` : next}</p> : null}
        {world ? <WorldWall world={world} /> : null}
        <SourceLine source={world?.publishers} />
      </div>
    </AppShell>
  );
}
