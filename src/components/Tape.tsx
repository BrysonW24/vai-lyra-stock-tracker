'use client';

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { TapePause, useTapePause } from '@/components/TapePause';
import { estimatedLoop, tapeFits, tapeSeconds } from '@/lib/tape';

export interface TapeItem {
  key: string;
  /** What it says: the tape's length is estimated from the words until it can be measured. */
  words: string;
  /** Draws it. `copy` is the loop's second copy: hidden from a screen reader and the Tab key. */
  draw: (copy: boolean) => ReactNode;
}

// A moving tape fades at both edges, so a figure slides under the name instead of being cut through
// (Lyra-walk, 17 Dec). A still row fades at its right edge only (Lyra-comms ruling, 21 Dec).
const MOVING_FADE = '[-webkit-mask-image:linear-gradient(90deg,transparent,#000_24px,#000_88%,transparent)] [mask-image:linear-gradient(90deg,transparent,#000_24px,#000_88%,transparent)]';
const STILL_FADE = '[-webkit-mask-image:linear-gradient(90deg,#000_calc(100%-24px),transparent)] [mask-image:linear-gradient(90deg,#000_calc(100%-24px),transparent)]';
const NO_FADE = 'motion-reduce:[-webkit-mask-image:none] motion-reduce:[mask-image:none]';
/**
 * A tape that stacks on the narrowest phone (`stack`). Below 366 its entries cannot fit beside its name, and a
 * moving row there starts with its first letter under the fade and its figure past the hold button. So there it
 * stands still: the name on a line of its own, the entries side by side under it, no fade and no button.
 * `!` so it also wins over the reduced-motion row, which is the same entries laid out another way.
 * From 366 and not 375: Safari's engine leaves its scroll bar out of the width, so a 375 screen can measure under
 * 374 and would stack, then change height when a panel hides the bar. A 360 phone stacks.
 */
const STACK = {
  box: 'max-[365px]:flex-wrap',
  lead: 'max-[365px]:w-full',
  row: 'max-[365px]:!grid max-[365px]:basis-full max-[365px]:grid-cols-2 max-[365px]:gap-x-[16px] max-[365px]:!overflow-visible max-[365px]:!py-0 max-[365px]:!pb-[8px] max-[365px]:pl-[16px] max-[365px]:![-webkit-mask-image:none] max-[365px]:![mask-image:none]',
  entry: 'max-[365px]:min-w-0',
  run: 'max-[365px]:!hidden',
  hold: 'max-[365px]:!hidden',
} as const;
const STILL_FADE_REDUCED = 'motion-reduce:[-webkit-mask-image:linear-gradient(90deg,#000_calc(100%-24px),transparent)] motion-reduce:[mask-image:linear-gradient(90deg,#000_calc(100%-24px),transparent)]';

/** The width of one loop and of the row it moves in, kept up to date. Null until both can be measured. */
function useTapeSize() {
  const box = useRef<HTMLDivElement>(null);
  const lead = useRef<HTMLSpanElement>(null);
  const loop = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ loop: number; room: number } | null>(null);

  useEffect(() => {
    const measure = () => {
      const width = loop.current?.getBoundingClientRect().width ?? 0;
      // The room without the hold button, which a tape that fits does not have.
      const room = (box.current?.clientWidth ?? 0) - (lead.current?.getBoundingClientRect().width ?? 0);
      // Held, or under reduced motion, the run is not drawn and measures 0: the last size stands.
      if (width <= 0 || room <= 0) return;
      setSize((was) => (was && was.loop === width && was.room === room ? was : { loop: width, room }));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(measure);
    for (const part of [box.current, lead.current, loop.current]) if (part) watch.observe(part);
    return () => watch.disconnect();
  }, []);

  return { box, lead, loop, size };
}

/** True while nobody can see the tape: it is off the screen, or the browser tab is hidden. */
function useAway(box: RefObject<HTMLDivElement | null>) {
  const [away, setAway] = useState(false);
  useEffect(() => {
    let offScreen = false;
    const settle = () => setAway(offScreen || document.hidden);
    document.addEventListener('visibilitychange', settle);
    const watch =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver((seen) => {
            offScreen = !seen[seen.length - 1]!.isIntersecting;
            settle();
          });
    if (box.current) watch?.observe(box.current);
    return () => {
      document.removeEventListener('visibilitychange', settle);
      watch?.disconnect();
    };
  }, [box]);
  return away;
}

/**
 * One moving tape: what leads it, its entries going right to left at the one speed (`lib/tape.ts`), and a
 * 44px button at the right end that holds that tape only. A tape whose entries fit its row stands still,
 * with no button. It waits while a finger is on it, under a mouse, off the screen and in a hidden tab.
 *
 * Held, it turns into a still row from its first entry: one line, scrolled by hand, every entry reachable
 * with Tab (audit V5B-028). Under reduced motion nothing moves and there is no button: `still="wrap"`
 * (figures) wraps, each once; `still="scroll"` (headlines, facts) keeps one line, scrolled by hand. That
 * kind's still row is added only while held, so a screen reader and the Tab key meet each entry once.
 */
export function Tape({ name, lead, items, kind, still = 'wrap', stack = false }: {
  /** What the hold button calls it: "Pause the Markets tape". */
  name: string;
  /** What stands before the entries: the tape's name, or its own controls. */
  lead: ReactNode;
  items: TapeItem[];
  /** What the entries are, for a screen reader: "Markets figures". */
  kind: 'figures' | 'headlines' | 'facts';
  still?: 'wrap' | 'scroll';
  /** Below 366 it stands still with its name above its entries. For a tape of figures (`still="wrap"`). */
  stack?: boolean;
}) {
  const { paused, toggle } = useTapePause();
  const { box, lead: leadBox, loop, size } = useTapeSize();
  const away = useAway(box);
  const [touched, setTouched] = useState(false);
  const run = useRef<HTMLDivElement>(null);
  const stands = size !== null && tapeFits(size.loop, size.room);
  // Rounded here, once, so the place kept below is worked out from the time the page really uses: a
  // hundredth of a second out each loop is a jump once a tape has run for an hour.
  const seconds = Math.round(tapeSeconds(size?.loop ?? estimatedLoop(items.map((item) => item.words))) * 100) / 100;

  // A new time for the loop would move a running tape to another place, further the longer it has run.
  // It stays where it is instead.
  const lastSeconds = useRef(seconds);
  useLayoutEffect(() => {
    const before = lastSeconds.current;
    lastSeconds.current = seconds;
    const moving = run.current?.getAnimations?.()[0];
    if (!moving || before === seconds || typeof moving.currentTime !== 'number') return;
    moving.currentTime = ((moving.currentTime / (before * 1000)) % 1) * seconds * 1000;
  }, [seconds]);

  const wraps = still === 'wrap';
  const reduced = wraps ? `motion-reduce:flex motion-reduce:flex-wrap motion-reduce:gap-y-[4px] motion-reduce:overflow-visible ${NO_FADE}` : '';
  return (
    <div ref={box} data-paused={paused || undefined} data-waits={away || touched || undefined} data-tape={name} className={`tape terminal-panel flex min-h-11 items-center overflow-hidden rounded-panel ${stack ? STACK.box : ''}`}>
      <span ref={leadBox} className={`flex shrink-0 items-center gap-1.5 pl-[16px] pr-[12px] ${stack ? STACK.lead : ''}`}>
        {lead}
      </span>

      {wraps || paused ? (
        <ul
          aria-label={`${name} ${kind}`}
          className={`no-scrollbar min-w-0 flex-1 items-center gap-x-[16px] overflow-x-auto py-[8px] pr-[16px] text-sub text-ink-2 ${STILL_FADE} ${paused ? 'flex' : 'hidden'} ${reduced} ${stack ? STACK.row : ''}`}
        >
          {items.map((item) => (
            <li key={item.key} className={`flex shrink-0 ${wraps ? 'motion-reduce:max-w-full' : ''} ${stack ? STACK.entry : ''}`}>
              {item.draw(false)}
            </li>
          ))}
        </ul>
      ) : null}

      <div
        onPointerDown={(event) => setTouched(event.pointerType === 'touch')}
        onPointerUp={() => setTouched(false)}
        onPointerCancel={() => setTouched(false)}
        className={`no-scrollbar min-w-0 flex-1 overflow-hidden text-sub text-ink-2 ${stands ? '' : MOVING_FADE} ${paused ? 'hidden' : ''} ${wraps ? 'motion-reduce:hidden' : `motion-reduce:overflow-x-auto ${STILL_FADE_REDUCED}`} ${stack ? STACK.run : ''}`}
      >
        <div ref={run} className={`flex w-max ${stands ? '' : 'tape-run'}`} style={stands ? undefined : { animationDuration: `${seconds}s` }}>
          {(stands ? [false] : [false, true]).map((copy) => (
            <div key={String(copy)} ref={copy ? undefined : loop} className={`flex shrink-0 items-center gap-x-[16px] pr-[16px] ${copy ? 'motion-reduce:hidden' : ''}`}>
              {items.map((item) => (
                <span key={item.key} className="contents">
                  {item.draw(copy)}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
      {stands && !paused ? null : <TapePause name={name} paused={paused} onToggle={toggle} className={stack ? STACK.hold : ''} />}
    </div>
  );
}
