import Link from 'next/link';
import { Ban, Check, ChevronRight, Clock, Database, Gauge, GitCompare, Hash, Heart, Newspaper, Send, Settings, ShieldCheck, Trash2, TrendingUp, User, type LucideIcon } from 'lucide-react';
import { ICON, kitLabelClass } from '@/components/ScreenKit';
import type { Item } from '@/lib/ai/system-map/parts';
import { LIMIT_WORDS } from '@/lib/ai/system-map/limits';
import { LIMITS_AT } from './groups';
import { StateMark } from './marks';

const PICTURE: Record<string, LucideIcon> = {
  trade: Ban, figure: Hash, promise: TrendingUp, advice: GitCompare, consent: Check, orders: ShieldCheck, message: Send, settings: Settings, private: User, sample: Database,
  'too-often': Clock, upside: TrendingUp, rumour: Newspaper, push: Heart, 'lucky-few': Gauge, deleted: Trash2,
};

/** What it may never do. The limits in place come first, then the ones its new powers would need. */
export function Limits({ items }: { items: Item[] }) {
  const lists = [['In place today', items.filter((item) => item.state === 'working')], ['New powers need new limits', items.filter((item) => item.state !== 'working')]] as const;
  return lists.map(([label, some]) => (
    <section key={label} aria-label={label} className="grid gap-[8px]">
      <h2 className={kitLabelClass}>{label}</h2>
      <ul className="grid gap-[8px] lg:grid-cols-3 lg:gap-[12px]">
        {some.map((item) => {
          const Icon = PICTURE[item.id] ?? Ban;
          return (
            <li key={item.id}>
              <Link href={`${LIMITS_AT}/${item.id}`} prefetch={false} className={`terminal-panel flex h-full min-h-[56px] items-center gap-[12px] rounded-panel px-[16px] py-[8px] ${item.state === 'planned' ? 'border-blue' : ''}`}>
                <span aria-hidden className="grid h-[36px] w-[36px] shrink-0 place-items-center rounded-cell bg-negative-tint text-negative"><Icon size={18} strokeWidth={ICON.stroke} /></span>
                <span className="min-w-0 flex-1 text-body font-semibold leading-[1.3] text-ink">
                  {item.name}
                  {/* No mark beside one in place: a green dot next to "Trade" would read as trading being on. */}
                  {item.state === 'working' ? null : <span className="flex items-center gap-[6px] text-xs font-normal text-ink-3"><StateMark state={item.state} small />{LIMIT_WORDS[item.state]}</span>}
                </span>
                <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  ));
}
