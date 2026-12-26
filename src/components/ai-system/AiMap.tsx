import Link from 'next/link';
import { ArrowDown, ArrowRight, ChevronRight } from 'lucide-react';
import { ICON, IconTile } from '@/components/ScreenKit';
import type { Group } from '@/lib/ai/system-map/parts';
import { Chip } from './Chip';
import { LOOK, PARTS_AT } from './groups';
import { Dots } from './marks';

const CARD = 'terminal-panel rounded-panel';
const at = (id: string) => `${PARTS_AT}/${id}`;

/** The picture, the name and the dots: the way into a group. */
function Head({ group, items, chevron = false }: { group: Group; items: Group['items']; chevron?: boolean }) {
  const { icon, tile } = LOOK[group.id]!;
  return (
    <Link href={at(group.id)} prefetch={false} className="flex min-h-[44px] items-center gap-[12px]">
      <IconTile icon={icon} group={tile} row />
      <span className="min-w-0 flex-1">
        <span className="block text-body font-[650] leading-[1.3] text-ink">{group.name}</span>
        <Dots items={items} />
      </span>
      {chevron ? <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" /> : null}
    </Link>
  );
}

const COLUMNS = { 1: 'grid-cols-1', 2: 'grid-cols-2', 3: 'grid-cols-3' } as const;

/** A group on a laptop: what works shrinks to dots, and what is still to come has a box each. */
function Wide({ group, columns }: { group: Group; columns: keyof typeof COLUMNS }) {
  const coming = group.items.filter((item) => item.later);
  return (
    <section aria-label={group.name} className={`${CARD} grid content-start gap-[8px] p-[16px]`}>
      <Head group={group} items={group.items.filter((item) => !item.later)} />
      {coming.length ? (
        <div className={`grid gap-[8px] ${COLUMNS[columns]}`}>
          {coming.map((item) => <Chip key={item.id} item={item} href={`${at(group.id)}/${item.id}`} />)}
        </div>
      ) : (
        <p className="text-xs text-ink-3">No change planned</p>
      )}
    </section>
  );
}

const Down = () => <ArrowDown aria-hidden size={28} strokeWidth={1.5} className="mx-auto block text-ink-3" />;
const Across = () => <ArrowRight aria-hidden size={32} strokeWidth={1.5} className="mx-auto self-center text-ink-3" />;

/** The map: a flow on a laptop, a column of groups on a phone, as ecosystem-v2.html draws both. */
export function AiMap({ groups }: { groups: Group[] }) {
  const by = (id: string) => groups.find((group) => group.id === id)!;
  const path = ['reads', 'first', 'models', 'after', 'speaks'].map(by);
  const around = ['night', 'keeps', 'watches'].map(by);
  return (
    <>
      <div data-map="wide" className="hidden gap-[16px] lg:grid">
        <div className="grid grid-cols-[240px_minmax(0,1fr)_minmax(0,11fr)_minmax(0,1fr)_240px] items-center">
          <Wide group={by('reads')} columns={1} />
          <Across />
          <div className="grid gap-[8px]">
            <Wide group={by('first')} columns={3} />
            <Down />
            <Wide group={by('models')} columns={3} />
            <Down />
            <Wide group={by('after')} columns={2} />
          </div>
          <Across />
          <Wide group={by('speaks')} columns={1} />
        </div>
        <div className="grid grid-cols-3 items-stretch gap-[16px]">
          {around.map((group) => <Wide key={group.id} group={group} columns={2} />)}
        </div>
      </div>

      <div data-map="phone" className="grid gap-[12px] lg:hidden">
        <ol className="grid gap-[4px]">
          {path.map((group, index) => (
            <li key={group.id} className="grid gap-[4px]">
              <div className={`${CARD} px-[16px] py-[6px]`}><Head group={group} items={group.items} chevron /></div>
              {index < path.length - 1 ? <ArrowDown aria-hidden size={20} strokeWidth={1.5} className="mx-auto block text-ink-3" /> : null}
            </li>
          ))}
        </ol>
        <ul className={`${CARD} px-[16px]`}>
          {around.map((group) => (
            <li key={group.id} className="border-b border-line py-[6px] last:border-b-0"><Head group={group} items={group.items} chevron /></li>
          ))}
        </ul>
      </div>
    </>
  );
}
