import { Clock, Code, Database, Flag, ShieldCheck, Sparkles, User, type LucideIcon } from 'lucide-react';
import { ICON } from '@/components/ScreenKit';
import { KIND_WORDS, type StepKind } from '@/lib/ai/system-map/routes';

const LOOK: Record<StepKind, [LucideIcon, string]> = {
  you: [User, 'bg-accent-tint text-accent'],
  clock: [Clock, 'bg-accent-tint text-accent'],
  code: [Code, 'border border-line-strong bg-well text-ink-2'],
  read: [Database, 'bg-teal-tint text-teal'],
  model: [Sparkles, 'bg-blue text-white'],
  check: [ShieldCheck, 'bg-positive-tint text-positive'],
  out: [Flag, 'border border-line-strong bg-well text-ink-2'],
};
/** A step that is not built: an outline with nothing in it, so it reads quieter than one that runs. */
const QUIET = 'border border-dashed border-line-strong bg-panel text-ink-3';
const SIZE = {
  full: ['h-[36px] w-[36px] rounded-control', 'h-[18px] w-[18px]'],
  key: ['h-[24px] w-[24px] rounded-[6px]', 'h-[14px] w-[14px]'],
  // On a phone the whole route sits on one line, so the pictures share its width: 22px each when there is room.
  line: ['aspect-square min-w-0 max-w-[22px] flex-1 rounded-[6px]', 'h-[64%] w-[64%]'],
} as const;

/** One step's picture. It is never alone: a name, a key or a label always says what it is. */
export function StepTile({ kind, quiet = false, size = 'full' }: { kind: StepKind; quiet?: boolean; size?: keyof typeof SIZE }) {
  const [Icon, colour] = LOOK[kind];
  return (
    <span aria-hidden data-kind={kind} data-quiet={quiet || undefined} className={`grid shrink-0 place-items-center ${size === 'line' ? 'shrink' : ''} ${SIZE[size][0]} ${quiet ? QUIET : colour}`}>
      <Icon className={SIZE[size][1]} strokeWidth={ICON.stroke} />
    </span>
  );
}

/** What each picture means. A phone shows the ones that are not plain from their shape, as drawn. */
export function KindKey() {
  const plain: StepKind[] = ['you', 'clock', 'read', 'out'];
  return (
    <ul aria-label="Key" className="flex flex-wrap gap-x-[16px] gap-y-[8px] text-xs text-ink-2">
      {(Object.keys(LOOK) as StepKind[]).map((kind) => (
        <li key={kind} className={`items-center gap-[6px] ${plain.includes(kind) ? 'hidden lg:flex' : 'flex'}`}><StepTile kind={kind} size="key" />{KIND_WORDS[kind]}</li>
      ))}
      <li className="flex items-center gap-[6px]"><span aria-hidden className={`h-[24px] w-[24px] rounded-[6px] ${QUIET}`} />Not built yet</li>
    </ul>
  );
}
