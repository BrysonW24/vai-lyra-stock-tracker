import { MarketMapCard, MarketMapFailed } from '@/components/market/MarketMapCard';
import { UnsizedNames } from '@/components/market/UnsizedNames';
import { SectorMap } from '@/components/market/SectorMap';
import { EmptyState, ListCard, PlainRow } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { clockTime } from '@/lib/format';
import { groupName, type HeatMarket } from '@/lib/market/heat-map';
import { names as nameCount, sideCount } from '@/lib/market/heat-words';
import { formatMove, moveSide } from '@/lib/updates/flat-band';
import type { DashboardData } from '@/types/scanner';

type Read = HeatMarket | 'none' | null;

/** No map to draw: Lyra's own scan is not running here, or it could not be read. */
function NoMap({ read, data }: { read: 'none' | null; data: DashboardData }) {
  if (read === null) return <MarketMapFailed lastRead={data.latestRun?.finishedAt ? clockTime(data.latestRun.finishedAt) : null} />;
  return (
    <div className="terminal-panel rounded-card">
      <EmptyState line="No market map here." second="It is drawn from Lyra's own scan, which needs an account." />
    </div>
  );
}

/** Every sector: the map, then each as a row, so the ones that share a tile can be opened too. */
export function MarketPage({ read, data }: { read: Read; data: DashboardData }) {
  return (
    <div className="space-y-[12px]">
      <PageHeader title="The market by sector" sub="US names Lyra scans" backFallback="/" />
      {read === null || read === 'none' ? <NoMap read={read} data={data} /> : (
        <>
          <MarketMapCard market={read} />
          <ListCard title="Every sector, largest first">
            {read.groups.map(({ key, name, names, move }) => {
              const count = sideCount(names);
              return (
                <PlainRow
                  key={key}
                  name={name}
                  second={`${nameCount(names.length)}${count ? ` · ${count.count} ${count.did}` : ''}`}
                  value={move === null ? 'No price' : formatMove(move)}
                  tone={move === null ? 'flat' : moveSide(move)}
                  href={`/market/${key}`}
                  chevron
                />
              );
            })}
          </ListCard>
          <UnsizedNames names={read.unsized} />
        </>
      )}
    </div>
  );
}

/** One sector opened. A sector with no sized name still says so, and lists what it has. */
export function SectorPage({ sector, read, data }: { sector: string; read: Read; data: DashboardData }) {
  const name = groupName(sector) ?? 'Sector';
  if (read === null || read === 'none') {
    return (
      <div className="space-y-[12px]">
        <PageHeader title={name} backFallback="/market" />
        <NoMap read={read} data={data} />
      </div>
    );
  }
  const names = read.groups.find((group) => group.key === sector)?.names ?? [];
  const unsized = read.unsized.filter((row) => row.group === sector);
  return (
    <div className="space-y-[12px]">
      <PageHeader title={name} sub={`${names.length} of the ${nameCount(read.names.length)}`} backFallback="/market" />
      <SectorMap name={name} names={names} unsized={unsized.length} market={{ when: read.when, day: read.day, open: read.open }} />
      <UnsizedNames names={unsized} />
    </div>
  );
}
