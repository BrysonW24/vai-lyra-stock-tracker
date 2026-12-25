import { AppShell } from '@/components/AppShell';
import { Notice, SourceLine } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { NotReady } from '@/components/world-links/NotReady';
import { RoutesList } from '@/components/world-links/RouteViews';
import { getDashboardData } from '@/lib/data';
import { dayLabel, localDayIso, writtenDay } from '@/lib/local-day';
import { isQuiet, readRoutes } from '@/lib/world-links/read';
import { ROUTE_IDS, routesOf } from '@/lib/world-links/routes';
import { NOT_CAUSE } from '@/lib/world-links/words';

const TITLE = 'If this, then what';
export const metadata = { title: TITLE, description: 'What tended to follow a big move in one market, counted from past cases.' };

export const dynamic = 'force-dynamic';

export default async function WorldThenPage() {
  const [data, read] = await Promise.all([getDashboardData(), readRoutes(ROUTE_IDS)]);
  const found = read.status === 'ok' ? routesOf(read.rows) : null;
  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-3xl space-y-[12px] pb-28 xl:max-w-[1160px] xl:pb-6">
        {read.status === 'ok' && found ? (
          <>
            <RoutesList routes={found.routes} />
            {isQuiet(read.day, localDayIso(new Date())) ? <Notice kind="caution" headline="Waiting on newer sums" lines={[`The last ones are from ${dayLabel(read.day)}.`]} /> : null}
          </>
        ) : (
          <>
            <PageHeader title={TITLE} sub={read.status === 'failed' ? 'Could not load' : undefined} backHref="/world" />
            <NotReady status={read.status === 'ok' ? 'empty' : read.status} />
          </>
        )}
        <SourceLine source={read.status === 'ok' && found ? `Counts from the run for ${writtenDay(read.day)} · ${found.publishers} · ${NOT_CAUSE}` : undefined} />
      </div>
    </AppShell>
  );
}
