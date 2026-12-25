import { Frame } from '@/components/ai-system/Frame';
import { RouteRows } from '@/components/ai-system/RouteRows';
import { KindKey } from '@/components/ai-system/StepTile';
import { MAP } from '@/components/ai-system/groups';
import { routesNow } from '@/lib/ai/system-map/now';

export const metadata = { title: 'The route each AI job takes' };
export const dynamic = 'force-dynamic';

export default function RoutesPage() {
  return (
    <Frame title="The routes" sub="What each AI job does, step by step" backHref={MAP} beside={<KindKey />}>
      <RouteRows routes={routesNow()} />
    </Frame>
  );
}
