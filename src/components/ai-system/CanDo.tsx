import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { ICON, IconTile, kitLabelClass } from '@/components/ScreenKit';
import { STATES, allItems, countOf, type Group, type State } from '@/lib/ai/system-map/parts';
import { Chip } from './Chip';
import { CAN_DO_AT, LOOK } from './groups';
import { Dots, StateKey } from './marks';

const BAR: Record<State, string> = { working: 'bg-positive', planned: 'bg-blue', partly: 'bg-accent', off: 'bg-pending' };
/** The five columns on a laptop, as capabilities-v2.html stacks the eight groups. */
const COLUMNS = [['answer', 'log'], ['explain'], ['compare', 'find'], ['warn'], ['remember', 'act']];

function CountCard({ groups }: { groups: Group[] }) {
  const items = allItems(groups);
  const count = countOf(items);
  return (
    <section aria-label="Working today" className="terminal-panel grid gap-[8px] rounded-panel p-[16px]">
      <h2 className={kitLabelClass}>Working today</h2>
      <p className="text-title text-ink-2"><b className="text-figure font-bold leading-none tracking-[-0.02em] tabular-nums text-ink">{count.working}</b> of {items.length}</p>
      <div aria-hidden className="flex h-[12px] gap-[2px] overflow-hidden rounded-full">
        {STATES.filter((state) => count[state]).map((state) => <span key={state} className={BAR[state]} style={{ flexGrow: count[state], flexBasis: 0 }} />)}
      </div>
      <StateKey items={items} />
    </section>
  );
}

/** Everything it can do: a grid on a laptop, one row for each group on a phone. */
export function CanDo({ groups }: { groups: Group[] }) {
  const by = (id: string) => groups.find((group) => group.id === id)!;
  return (
    <>
      <CountCard groups={groups} />
      <div data-can-do="wide" className="hidden grid-cols-5 items-start gap-[12px] lg:grid">
        {COLUMNS.map((ids) => (
          <div key={ids[0]} className="grid gap-[12px]">
            {ids.map(by).map((group) => (
              <section key={group.id} aria-label={group.name} className="terminal-panel grid gap-[8px] rounded-panel p-[16px]">
                <h2 className="mb-[4px] flex items-center gap-[8px] text-body font-[650] leading-[1.2] text-ink">
                  <IconTile icon={LOOK[group.id]!.icon} group={LOOK[group.id]!.tile} row />
                  {group.name}
                </h2>
                {group.items.map((item) => <Chip key={item.id} item={item} href={`${CAN_DO_AT}/${group.id}/${item.id}`} />)}
              </section>
            ))}
          </div>
        ))}
      </div>
      <ul data-can-do="phone" className="terminal-panel rounded-panel px-[16px] lg:hidden">
        {groups.map((group) => (
          <li key={group.id} className="border-b border-line last:border-b-0">
            <Link href={`${CAN_DO_AT}/${group.id}`} prefetch={false} className="flex min-h-[52px] items-center gap-[12px] py-[6px]">
              <IconTile icon={LOOK[group.id]!.icon} group={LOOK[group.id]!.tile} row />
              <span className="min-w-0 flex-1">
                <span className="block text-body font-semibold leading-[1.3] text-ink">{group.name}</span>
                <Dots items={group.items} />
              </span>
              <span className="shrink-0 text-sub tabular-nums text-ink-2">{countOf(group.items).working} of {group.items.length}</span>
              <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
