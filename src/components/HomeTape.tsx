'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { DataMark } from '@/components/phone/DataLabel';
import { TapePause, useTapePause } from '@/components/TapePause';
import { formatMove, moveSide } from '@/lib/updates/flat-band';

/** One figure on a tape: its name, the figure in bold, then its move, green up and red down. */
export interface TapeFigure {
  key: string;
  name: string;
  value: string;
  /** Percent since the previous close. Left out when there is none. */
  move?: number | null;
  href: string;
  /** A seeded figure says so on itself, so a mixed tape never reads as all live. */
  sample?: boolean;
}

// Falls in the render's full --negative, not the soft red (Lyra-check-a, 21 Dec).
const MOVE_TONE = { up: 'text-positive', down: 'text-negative', flat: 'text-ink-2' } as const;

function Figure({ figure }: { figure: TapeFigure }) {
  return (
    <>
      <span>{figure.name}</span> <b className="font-semibold text-ink">{figure.value}</b>
      {figure.sample ? <DataMark kind="sample" /> : null}
      {typeof figure.move === 'number' && Number.isFinite(figure.move) ? (
        <>
          {' '}
          <span className={MOVE_TONE[moveSide(figure.move)]}>{formatMove(figure.move)}</span>
        </>
      ) : null}
    </>
  );
}

const ITEM = 'inline-flex min-h-11 shrink-0 items-center gap-1 whitespace-nowrap transition hover:text-ink';

/** A figure opens its source in a new tab; a headline opens inside Lyra. */
function Item({ href, label, copy, children }: { href: string; label: string; copy?: boolean; children: ReactNode }) {
  const hidden = { 'aria-hidden': copy || undefined, tabIndex: copy ? -1 : undefined };
  // The loop's copy is only for the moving run: under reduced motion each entry shows once.
  const look = copy ? `${ITEM} motion-reduce:hidden` : ITEM;
  return href.startsWith('/') ? (
    <Link href={href} className={look} {...hidden}>
      {children}
    </Link>
  ) : (
    <a href={href} target="_blank" rel="noopener noreferrer" title={`Open source for ${label}`} className={look} {...hidden}>
      {children}
    </a>
  );
}

export type TapeEntry = { kind: 'figure'; figure: TapeFigure } | { kind: 'headline'; key: string; text: string; href: string };

const entryKey = (entry: TapeEntry) => (entry.kind === 'figure' ? entry.figure.key : entry.key);
const entryLabel = (entry: TapeEntry) => (entry.kind === 'figure' ? entry.figure.name : entry.text);

function EntryBody({ entry }: { entry: TapeEntry }) {
  return entry.kind === 'figure' ? <Figure figure={entry.figure} /> : <b className="font-semibold text-ink">{entry.text}</b>;
}

// A moving tape fades at both edges, so a figure slides under the name instead of being cut through
// (Lyra-walk, 17 Dec). A still row fades at its right edge only (Lyra-comms ruling, 21 Dec).
const MOVING_FADE = '[-webkit-mask-image:linear-gradient(90deg,transparent,#000_24px,#000_88%,transparent)] [mask-image:linear-gradient(90deg,transparent,#000_24px,#000_88%,transparent)]';
const STILL_FADE = '[-webkit-mask-image:linear-gradient(90deg,#000_calc(100%-24px),transparent)] [mask-image:linear-gradient(90deg,#000_calc(100%-24px),transparent)]';
const NO_FADE = 'motion-reduce:[-webkit-mask-image:none] motion-reduce:[mask-image:none]';
const STILL_FADE_REDUCED = 'motion-reduce:[-webkit-mask-image:linear-gradient(90deg,#000_calc(100%-24px),transparent)] motion-reduce:[mask-image:linear-gradient(90deg,#000_calc(100%-24px),transparent)]';

/**
 * Home's tapes, as revision 3 draws them: the name in small blue capitals, the figures or headlines
 * moving behind it, and a 44px button at the right end that holds that tape only. A held tape turns
 * into a still row from its first figure: one line, scrolled by hand, every figure reachable with Tab
 * (audit V5B-028). Where figures left the tape for the render, its name opens the page that has them.
 * Under reduced motion nothing moves and there is no button: figures stand still and wrap, each once;
 * headlines keep their one line, scrolled by hand. A headline still row is added only while held, so
 * a screen reader and the Tab key meet each headline once.
 */
export function HomeTape({
  name,
  href,
  entries,
  speed,
  sample = false,
  still = 'wrap',
}: {
  name: string;
  /** Where the tape's name goes, when the rest of what it once carried is on another page. */
  href?: string;
  entries: TapeEntry[];
  /** The CSS track that sets how fast it moves. */
  speed: 'context-track' | 'macro-track' | 'intel-track';
  /** The whole tape is sample figures. */
  sample?: boolean;
  /** How the still row sits under reduced motion: figures wrap, headlines scroll. Held, it is always one line. */
  still?: 'wrap' | 'scroll';
}) {
  const { paused, toggle } = useTapePause();
  const wraps = still === 'wrap';
  const reduced = wraps ? `motion-reduce:flex motion-reduce:flex-wrap motion-reduce:gap-y-[4px] motion-reduce:overflow-visible ${NO_FADE}` : '';
  return (
    <div data-paused={paused || undefined} data-tape={name} className="intel-marquee terminal-panel flex min-h-11 items-center overflow-hidden rounded-panel">
      <span className="flex shrink-0 items-center gap-1.5 pl-[16px] pr-[12px]">
        {href ? (
          <Link href={href} className="flex min-h-11 items-center text-xs font-semibold uppercase tracking-[0.08em] text-blue-info">
            {name}
          </Link>
        ) : (
          <span className="text-xs font-semibold uppercase tracking-[0.08em] text-blue-info">{name}</span>
        )}
        {sample ? <DataMark kind="sample" /> : null}
      </span>

      {wraps || paused ? (
        <ul
          aria-label={`${name} ${entries.some((entry) => entry.kind === 'headline') ? 'headlines' : 'figures'}`}
          className={`no-scrollbar min-w-0 flex-1 items-center gap-x-[16px] overflow-x-auto py-[8px] pr-[16px] text-sub text-ink-2 ${STILL_FADE} ${paused ? 'flex' : 'hidden'} ${reduced}`}
        >
          {entries.map((entry) => (
            <li key={entryKey(entry)} className="flex shrink-0">
              <Item href={entry.kind === 'figure' ? entry.figure.href : entry.href} label={entryLabel(entry)}>
                <EntryBody entry={entry} />
              </Item>
            </li>
          ))}
        </ul>
      ) : null}

      <div className={`no-scrollbar min-w-0 flex-1 overflow-hidden text-sub text-ink-2 ${MOVING_FADE} ${paused ? 'hidden' : ''} ${wraps ? 'motion-reduce:hidden' : `motion-reduce:overflow-x-auto ${STILL_FADE_REDUCED}`}`}>
        <div className={`${speed} flex w-max items-center gap-x-[16px] pr-[16px]`}>
          {[...entries, ...entries].map((entry, i) => (
            <Item key={`${entryKey(entry)}-${i}`} href={entry.kind === 'figure' ? entry.figure.href : entry.href} label={entryLabel(entry)} copy={i >= entries.length}>
              <EntryBody entry={entry} />
            </Item>
          ))}
        </div>
      </div>
      <TapePause name={name} paused={paused} onToggle={toggle} />
    </div>
  );
}
