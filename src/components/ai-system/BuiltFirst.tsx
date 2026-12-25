import { ArrowRight, Check, KeyRound } from 'lucide-react';
import { IconTile } from '@/components/ScreenKit';
import { FIRST, type FirstId, type Group, type Item } from '@/lib/ai/system-map/parts';
import { Chip } from './Chip';
import { CAN_DO_AT, ROUTES_AT } from './groups';

/** The queue opens up a step of a route, not a thing in the list of what it can do. */
const FINISH_LATER: Item = { id: 'finish-later', name: 'Finish it later', state: 'planned', today: [], first: 'queue' };

/** What has to be built first, and what each one opens up. Added up from the list, so it can't disagree with it. */
export function BuiltFirst({ groups }: { groups: Group[] }) {
  return (
    <ul className="terminal-panel rounded-panel px-[16px]">
      {(Object.keys(FIRST) as FirstId[]).map((id) => {
        const opens = groups.flatMap((group) => group.items.filter((item) => item.first === id).map((item) => ({ item, href: `${CAN_DO_AT}/${group.id}/${item.id}` })));
        if (id === 'queue') opens.push({ item: FINISH_LATER, href: `${ROUTES_AT}/model-fails` });
        return opens.length ? (
          <li key={id} className="grid items-center gap-[12px] border-b border-line py-[12px] last:border-b-0 lg:grid-cols-[230px_40px_minmax(0,1fr)]">
            <span className="flex items-center gap-[12px]">
              <IconTile icon={id === 'nothing' ? Check : KeyRound} group="desk" row />
              <span className="min-w-0">
                <span className="block text-body font-semibold leading-[1.3] text-ink">{FIRST[id].name}</span>
                <span className="block text-xs text-ink-3">{FIRST[id].line}</span>
              </span>
            </span>
            <ArrowRight aria-hidden size={28} strokeWidth={1.5} className="hidden text-ink-3 lg:block" />
            <span className="flex flex-wrap gap-[8px]">
              {opens.map(({ item, href }) => <Chip key={item.id} item={item} href={href} />)}
            </span>
          </li>
        ) : null;
      })}
    </ul>
  );
}
