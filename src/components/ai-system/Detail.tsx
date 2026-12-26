import Link from 'next/link';
import { Check, ChevronRight, KeyRound } from 'lucide-react';
import { MarkedText } from '@/components/MarkedText';
import { ICON, IconTile, kitLabelClass } from '@/components/ScreenKit';
import { liveFact } from '@/lib/ai/system-map/now';
import { FIRST, STATE_WORDS, findItem, type FirstId, type Group, type Item, type State } from '@/lib/ai/system-map/parts';
import { ROUTES, ROUTE_OF } from '@/lib/ai/system-map/routes';
import { writtenDay } from '@/lib/local-day';
import { Chip } from './Chip';
import { ROUTES_AT } from './groups';
import { StateMark } from './marks';

const CARD = 'terminal-panel rounded-panel px-[16px]';
const ROW = 'flex min-h-[52px] items-center gap-[12px] py-[8px]';

/** Parts as rows, each opening its own page. */
export function ItemRows({ items, at }: { items: Item[]; at: string }) {
  return (
    <ul className={CARD}>
      {items.map((item) => (
        <li key={item.id} className="border-b border-line last:border-b-0">
          <Link href={`${at}/${item.id}`} prefetch={false} className={ROW}>
            <StateMark state={item.state} />
            <span className="min-w-0 flex-1">
              <span className="block text-body font-semibold leading-[1.3] text-ink"><MarkedText text={item.name} /><span className="sr-only">, {STATE_WORDS[item.state].toLowerCase()}</span></span>
              {item.later ? <span className="block text-xs text-ink-3"><MarkedText text={item.later} /></span> : null}
            </span>
            <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** A group opened: its parts, the ones still to come first in a card of their own. */
export function GroupList({ group, at }: { group: Group; at: string }) {
  const coming = group.items.filter((item) => item.later);
  const rest = group.items.filter((item) => !item.later);
  return [coming, rest].filter((items) => items.length).map((items) => <ItemRows key={items[0]!.id} items={items} at={`${at}/${group.id}`} />);
}

/** What has to be built before a part or a route can work. */
export function BuiltFirstCard({ id }: { id: FirstId }) {
  return (
    <section aria-label="Built first" className="grid gap-[8px]">
      <h2 className={kitLabelClass}>Built first</h2>
      <div className={`${CARD} ${ROW}`}>
        <IconTile icon={id === 'nothing' ? Check : KeyRound} group="desk" row />
        <div className="min-w-0">
          <p className="text-body font-semibold leading-[1.3] text-ink">{FIRST[id].name}</p>
          <p className="text-xs text-ink-3">{FIRST[id].line}</p>
        </div>
      </div>
    </section>
  );
}

function Fact({ name, value }: { name: string; value: string }) {
  return (
    <section aria-label={name} className={`${CARD} py-[12px]`}>
      <p className="text-body font-semibold text-ink">{name}</p>
      <p className="text-sub text-ink-2">{value}</p>
    </section>
  );
}

/** One part opened: its state, what it does today, what is not built yet, and what that needs first. */
export async function Detail({ item, parts, partsAt, words = STATE_WORDS }: { item: Item; parts: Group[]; partsAt: string; words?: Record<State, string> }) {
  const live = item.live ? await liveFact(item.live) : null;
  const route = ROUTES.find((one) => one.id === ROUTE_OF[item.id]);
  const uses = (item.uses ?? []).flatMap((id) => findItem(parts, id) ?? []);
  return (
    <>
      <section aria-label="Today" className={CARD}>
        <div className={`flex items-start gap-[12px] py-[12px] ${item.later ? 'border-b border-line' : ''}`}>
          <span className="flex h-[24px] items-center"><StateMark state={item.state} /></span>
          <div className="min-w-0">
            <p className="text-body font-semibold text-ink">{words[item.state]}</p>
            {item.today.map((line) => <p key={line} className="text-sub text-ink-2"><MarkedText text={line} /></p>)}
            {item.state === 'off' ? <p className="text-sub text-ink-2">It is switched off, so it does nothing today.</p> : null}
          </div>
        </div>
        {item.later ? (
          <div className="flex items-start gap-[12px] py-[12px]">
            <span className="flex h-[24px] items-center"><StateMark state="planned" /></span>
            <div className="min-w-0">
              <p className="text-body font-semibold text-ink">{item.state === 'planned' ? 'What it would do' : 'Not built yet'}</p>
              <p className="text-sub text-ink-2"><MarkedText text={item.later} /></p>
            </div>
          </div>
        ) : null}
      </section>
      {live ? <Fact name={live.name} value={live.value} /> : null}
      {item.seen ? <Fact name={item.state === 'off' ? 'Last seen switched off' : 'Last seen running'} value={writtenDay(item.seen)} /> : null}
      {route ? (
        <Link href={`${ROUTES_AT}/${route.id}`} prefetch={false} className={`${CARD} ${ROW}`}>
          <span className="min-w-0 flex-1">
            <span className="block text-body font-semibold leading-[1.3] text-ink">{item.later ? 'Changes this route' : 'The route it takes'}</span>
            <span className="block text-xs text-ink-3"><MarkedText text={route.name} /></span>
          </span>
          <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />
        </Link>
      ) : null}
      {item.first ? <BuiltFirstCard id={item.first} /> : null}
      {uses.length ? (
        <section aria-label="What it uses" className="grid gap-[8px]">
          <h2 className={kitLabelClass}>What it uses</h2>
          <div className="flex flex-wrap gap-[8px]">
            {uses.map(({ group, item: used }) => <Chip key={used.id} item={used} href={`${partsAt}/${group.id}/${used.id}`} />)}
          </div>
        </section>
      ) : null}
    </>
  );
}
