import { notFound } from 'next/navigation';
import { BuiltFirstCard } from '@/components/ai-system/Detail';
import { Frame } from '@/components/ai-system/Frame';
import { RouteSteps } from '@/components/ai-system/RouteSteps';
import { ROUTES_AT } from '@/components/ai-system/groups';
import { StateMark } from '@/components/ai-system/marks';
import { routesNow } from '@/lib/ai/system-map/now';
import { STATE_WORDS } from '@/lib/ai/system-map/parts';
import { stepsToday } from '@/lib/ai/system-map/routes';

export const metadata = { title: 'The route an AI job takes' };
export const dynamic = 'force-dynamic';

export default async function RoutePage({ params }: { params: Promise<{ route: string }> }) {
  const { route: id } = await params;
  const route = routesNow().find((one) => one.id === id);
  if (!route) notFound();
  const planned = route.state === 'planned';
  const today = stepsToday(route);
  const all = route.steps.length;
  return (
    <Frame title={route.name} sub={planned ? 'Not built yet' : today === all ? `All ${all} steps work` : `${today} of ${all} steps work`} backHref={ROUTES_AT}>
      <section aria-label="Today" className="terminal-panel flex items-start gap-[12px] rounded-panel px-[16px] py-[12px]">
        <span className="flex h-[24px] items-center"><StateMark state={route.state} /></span>
        <div className="min-w-0">
          <p className="text-body font-semibold text-ink">{STATE_WORDS[route.state]}</p>
          {route.why ? <p className="text-sub text-ink-2">{route.why}</p> : null}
          {planned ? <p className="text-sub text-ink-2">This is how it would go.</p> : null}
        </div>
      </section>
      <RouteSteps route={route} />
      {route.first ? <BuiltFirstCard id={route.first} /> : null}
    </Frame>
  );
}
