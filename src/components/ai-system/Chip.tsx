import Link from 'next/link';
import { MarkedText } from '@/components/MarkedText';
import { STATE_WORDS, type Item } from '@/lib/ai/system-map/parts';
import { StateMark } from './marks';

/** One part in a box with its mark, a link to what it does. Blue is only for a part that is not built yet. */
export function Chip({ item, href }: { item: Item; href: string }) {
  const look = item.state === 'planned' ? 'border-blue bg-blue-tint text-ink' : `border-line-strong bg-panel hover:bg-well ${item.state === 'off' ? 'text-ink-3' : 'text-ink'}`;
  return (
    <Link href={href} prefetch={false} className={`flex min-h-[44px] min-w-0 items-center gap-[8px] rounded-control border px-[12px] text-sub leading-[1.2] transition ${look}`}>
      <StateMark state={item.state} />
      <span className="min-w-0"><MarkedText text={item.name} /><span className="sr-only">, {STATE_WORDS[item.state].toLowerCase()}</span></span>
    </Link>
  );
}
