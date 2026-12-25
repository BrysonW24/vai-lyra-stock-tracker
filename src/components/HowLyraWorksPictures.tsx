import { BriefcaseBusiness, Check, Database, List, Send, Target, X, type LucideIcon } from 'lucide-react';
import { ICON, IconTile } from '@/components/ScreenKit';

/**
 * The small pictures on How Lyra works, as account-how-it-works-v3.html draws them. They show how something is
 * worked out, never a reader's own figures: a bar with no real figure behind it says it is an example.
 */

const STEPS: [name: string, icon: LucideIcon][] = [
  ['Data', Database],
  ['Score', Target],
  ['Your book', BriefcaseBusiness],
  ['Rank', List],
  ['Send', Send],
  ['Check', Check],
];

/** The six steps in order, joined by a line. Six 36px tiles fit a 320px phone, where the kit's 44px FlowSteps do not. */
export function SixSteps() {
  return (
    <ol aria-label="The steps, in order" className="grid grid-cols-6 text-center text-small leading-[1.35] text-ink-2">
      {STEPS.map(([name, icon], place) => (
        <li key={name} className="relative grid content-start justify-items-center gap-[4px]">
          {place > 0 ? <span aria-hidden className="absolute left-[calc(-50%+18px)] right-[calc(50%+18px)] top-[17px] h-[2px] bg-line-strong" /> : null}
          <IconTile icon={icon} row />
          {name}
        </li>
      ))}
    </ol>
  );
}

/** 0 to 100 with the two score lines marked: hollow, then grey from worth watching, then ink from a strong setup. */
export function ScoreScale({ watch, strong }: { watch: number; strong: number }) {
  const parts = [
    { name: 'below', width: watch, look: 'border border-line-strong bg-panel' },
    { name: 'watch', width: strong - watch, look: 'bg-ink-3' },
    { name: 'strong', width: 100 - strong, look: 'bg-ink' },
  ];
  return (
    <div role="img" aria-label={`On a scale from 0 to 100, worth watching starts at ${watch} and a strong setup at ${strong}`}>
      <div className="flex h-[8px] gap-[2px] overflow-hidden rounded-full">
        {parts.map(({ name, width, look }) => <span key={name} data-part={name} className={`block basis-0 ${look}`} style={{ flexGrow: width }} />)}
      </div>
      <div className="relative mt-[6px] h-[18px] text-small tabular-nums text-ink-3">
        <span className="absolute left-0">0</span>
        <span className="absolute -translate-x-1/2" style={{ left: `${watch}%` }}>{watch}</span>
        <span className="absolute -translate-x-1/2" style={{ left: `${strong}%` }}>{strong}</span>
        <span className="absolute right-0">100</span>
      </div>
    </div>
  );
}

/** Marks along a line, in order and not to scale: a square for the one everything is measured from, a dot for the rest. */
export function MarksInOrder({ marks, label }: { marks: { name: string; at: number; from?: boolean }[]; label: string }) {
  return (
    <div role="img" aria-label={label} className="px-[20px] pb-[26px] pt-[10px]">
      <div className="relative h-[2px] bg-line-strong">
        {marks.map(({ name, at, from }) => (
          <span key={name} className="absolute top-1/2" style={{ left: `${at * 100}%` }}>
            <span className={`absolute h-[12px] w-[12px] -translate-x-1/2 -translate-y-1/2 bg-ink ${from ? 'rounded-[2px]' : 'rounded-full'}`} />
            <span className="absolute top-[10px] -translate-x-1/2 whitespace-nowrap text-small text-ink-3">{name}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/** A bar with marks across it, for an example. `fill` and `at` are shares of the bar, 0 to 1, and each word sits under its own place. */
export function ExampleBar({ fill, marks = [], words = [], label }: { fill?: number; marks?: number[]; words?: { text: string; at: number }[]; label: string }) {
  return (
    <div role="img" aria-label={label} className="pt-[5px]">
      <div className="relative h-[8px] rounded-full bg-well">
        {fill ? <span className="absolute inset-y-0 left-0 rounded-full bg-ink-3" style={{ width: `${fill * 100}%` }} /> : null}
        {marks.map((at) => <span key={at} className="absolute -bottom-[5px] -top-[5px] ml-[-1px] w-[2px] bg-ink" style={{ left: `${at * 100}%` }} />)}
      </div>
      {words.length > 0 ? (
        <div className="relative mt-[8px] h-[18px] text-small text-ink-3">
          {words.map(({ text, at }) => (
            <span key={text} className={`absolute whitespace-nowrap ${at === 1 ? '-translate-x-full' : '-translate-x-1/2'}`} style={{ left: `${at * 100}%` }}>{text}</span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** What AI may and may not do, side by side. The two differ by a tick and a cross, and by their headings, not by colour. */
export function MayAndMayNot() {
  const sides: { name: string; icon: LucideIcon; does: string[] }[] = [
    { name: 'AI may', icon: Check, does: ['Explain a signal', 'Answer questions about your dashboard', 'Write the scout read'] },
    { name: 'AI may not', icon: X, does: ['Score', 'Rank', 'Build an order', 'Send an alert'] },
  ];
  return (
    <div className="grid grid-cols-2 gap-[12px]">
      {sides.map(({ name, icon: Icon, does }) => (
        <div key={name}>
          <p className="font-semibold text-ink">{name}</p>
          <ul aria-label={name} className="mt-[4px] grid gap-[6px] leading-[1.4]">
            {does.map((what) => (
              <li key={what} className="grid grid-cols-[16px_minmax(0,1fr)] gap-[6px]">
                <Icon aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="mt-[2px]" />
                {what}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
