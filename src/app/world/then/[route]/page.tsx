import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { Notice, SourceLine } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { NotReady } from '@/components/world-links/NotReady';
import { RoutePage } from '@/components/world-links/RouteViews';
import { getDashboardData } from '@/lib/data';
import { dayLabel, localDayIso, writtenDay } from '@/lib/local-day';
import { isQuiet, readRoutes } from '@/lib/world-links/read';
import { ROUTES, ROUTE_IDS, routeTitle, routesOf } from '@/lib/world-links/routes';
import { NOT_CAUSE, tabOf } from '@/lib/world-links/words';

type Props = { params: Promise<{ route: string }>; searchParams: Promise<{ ahead?: string | string[] }> };

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { route } = await params;
  const listed = ROUTES.find(({ id }) => id === route);
  return { title: listed ? routeTitle(listed.name) : 'If this, then what' };
}

/** One route's steps, where a row of "If this, then what" opens. */
export default async function WorldRoutePage({ params, searchParams }: Props) {
  const [{ route: id }, { ahead }] = await Promise.all([params, searchParams]);
  const listed = ROUTES.find((one) => one.id === id);
  if (!listed) notFound();
  const [data, read] = await Promise.all([getDashboardData(), readRoutes(ROUTE_IDS)]);
  const found = read.status === 'ok' ? routesOf(read.rows.filter((row) => row.id === id)) : null;
  const route = found?.routes[0];
  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-3xl space-y-[12px] pb-28 xl:max-w-[1160px] xl:pb-6">
        {read.status === 'ok' && route ? (
          <>
            <RoutePage route={route} start={tabOf(ahead)} />
            {isQuiet(read.day, localDayIso(new Date())) ? <Notice kind="caution" headline="Waiting on newer sums" lines={[`The last ones are from ${dayLabel(read.day)}.`]} /> : null}
          </>
        ) : (
          <>
            <PageHeader title={routeTitle(listed.name)} sub={read.status === 'failed' ? 'Could not load' : undefined} backHref="/world/then" />
            <NotReady status={read.status === 'ok' ? 'empty' : read.status} />
          </>
        )}
        <SourceLine source={read.status === 'ok' && route ? `Counts from the run for ${writtenDay(read.day)} · ${found.publishers} · ${NOT_CAUSE}` : undefined} />
      </div>
    </AppShell>
  );
}
