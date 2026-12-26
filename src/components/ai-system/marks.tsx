import { STATE_WORDS, STATES, countOf, type Item, type State } from '@/lib/ai/system-map/parts';

/**
 * The state marks, as ecosystem-v2.html draws them. Each has its own shape, so a state never rests on
 * colour alone: a full dot is working, a blue diamond is not built yet, a half dot is partly there and a
 * ring is built but switched off.
 */
const MARK: Record<State, string> = {
  working: 'rounded-full bg-positive',
  planned: 'rotate-45 scale-[.85] rounded-[3px] bg-blue',
  partly: 'rounded-full border-2 border-accent bg-[linear-gradient(90deg,rgb(var(--lyra-accent-rgb))_50%,transparent_50%)]',
  off: 'rounded-full border-[3px] border-pending',
};

export function StateMark({ state, small = false }: { state: State; small?: boolean }) {
  return <i aria-hidden data-state={state} className={`inline-block shrink-0 ${small ? 'h-[10px] w-[10px]' : 'h-[12px] w-[12px]'} ${MARK[state]}`} />;
}

/** "9 working, 1 partly there", for a reader who can't see the dots. */
export function inWords(items: Item[]): string {
  const count = countOf(items);
  return STATES.filter((state) => count[state] > 0).map((state) => `${count[state]} ${STATE_WORDS[state].toLowerCase()}`).join('; ');
}

/** One small mark for each part. */
export function Dots({ items }: { items: Item[] }) {
  if (!items.length) return null;
  return (
    <span className="mt-[4px] flex flex-wrap gap-[4px]">
      <span className="sr-only">{inWords(items)}</span>
      {items.map((item) => <StateMark key={item.id} state={item.state} small />)}
    </span>
  );
}

/** The key with its counts, added up from the list. A state nothing is in is left out. */
export function StateKey({ items }: { items: Item[] }) {
  const count = countOf(items);
  return (
    <ul aria-label="Key" className="flex flex-wrap gap-x-[12px] gap-y-[4px] text-xs text-ink-2">
      {STATES.filter((state) => count[state] > 0).map((state) => (
        <li key={state} className="flex items-center gap-[6px]">
          <StateMark state={state} />
          <span>{STATE_WORDS[state]} <b className="ml-[2px] font-semibold tabular-nums text-ink">{count[state]}</b></span>
        </li>
      ))}
    </ul>
  );
}
