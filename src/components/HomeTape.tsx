'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { DataMark } from '@/components/phone/DataLabel';
import { Tape } from '@/components/Tape';
import { formatMove, moveSide } from '@/lib/updates/flat-band';

/** One figure on a tape: its name, the figure in bold, then its move, green up and red down. */
export interface TapeFigure {
  key: string;
  name: string;
  value: string;
  /** Percent since the previous close. Left out when there is none. */
  move?: number | null;
  /** When the figure is from, in words: "Wed 23 Dec close", "at 1:05am". Left out when it is not known. */
  when?: string;
  href: string;
  /** A seeded figure says so on itself, so a mixed tape never reads as all live. */
  sample?: boolean;
}

// Falls in the render's full --negative, not the soft red (Lyra-check-a, 21 Dec).
const MOVE_TONE = { up: 'text-positive', down: 'text-negative', flat: 'text-ink-2' } as const;

/**
 * On a tape that stacks below 366 (`Tape`'s `stack`), a figure is two lines there: its name, with the sample mark
 * beside it, then the figure and its move. The same two lines in every state, so the tape is one height.
 */
const STACKED = {
  item: 'max-[365px]:w-full max-[365px]:flex-wrap max-[365px]:content-center max-[365px]:gap-y-0',
  name: 'max-[365px]:text-xs',
  mark: 'inline-flex max-[365px]:order-1',
  // Ends the first line: nothing to see, and nothing at all from 366 up.
  turn: 'hidden max-[365px]:order-2 max-[365px]:block max-[365px]:h-0 max-[365px]:basis-full',
  under: 'max-[365px]:order-3',
} as const;

function Figure({ figure, stack }: { figure: TapeFigure; stack?: boolean }) {
  if (stack) {
    return (
      <>
        <span className={STACKED.name}>{figure.name}</span>
        <span aria-hidden className={STACKED.turn} />
        <b className={`font-semibold text-ink ${STACKED.under}`}>{figure.value}</b>
        {figure.sample ? <span className={STACKED.mark}><DataMark kind="sample" /></span> : null}
        {typeof figure.move === 'number' && Number.isFinite(figure.move) ? <span className={`${MOVE_TONE[moveSide(figure.move)]} ${STACKED.under}`}>{formatMove(figure.move)}</span> : null}
        {figure.when ? <span className={`text-ink-3 ${STACKED.under}`}>{figure.when}</span> : null}
      </>
    );
  }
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
      {figure.when ? (
        <>
          {' '}
          <span className="text-ink-3">{figure.when}</span>
        </>
      ) : null}
    </>
  );
}

const ITEM = 'inline-flex min-h-11 shrink-0 items-center gap-1 whitespace-nowrap transition hover:text-ink';
// Standing still on a narrow phone, a figure is wider than its row: it breaks between its parts, never inside one.
const FIGURE_ITEM = 'motion-reduce:shrink motion-reduce:flex-wrap motion-reduce:content-center';

/** A figure opens its source in a new tab; a headline opens inside Lyra. */
function Item({ href, label, copy, wraps, stack, children }: { href: string; label: string; copy?: boolean; wraps?: boolean; stack?: boolean; children: ReactNode }) {
  const hidden = { 'aria-hidden': copy || undefined, tabIndex: copy ? -1 : undefined };
  // The loop's copy is only for the moving run: under reduced motion each entry shows once.
  const plain = copy ? `${ITEM} motion-reduce:hidden` : wraps ? `${ITEM} ${FIGURE_ITEM}` : ITEM;
  const look = stack && !copy ? `${plain} ${STACKED.item}` : plain;
  // Two copies of twelve stories: none is fetched before it is chosen.
  return href.startsWith('/') ? (
    <Link href={href} prefetch={false} className={look} {...hidden}>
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
// The sample mark is a word too.
const entryWords = (entry: TapeEntry) =>
  entry.kind === 'figure'
    ? [entry.figure.name, entry.figure.value, entry.figure.sample ? 'Sample' : '', typeof entry.figure.move === 'number' ? formatMove(entry.figure.move) : '', entry.figure.when ?? ''].filter(Boolean).join(' ')
    : entry.text;

function EntryBody({ entry, stack }: { entry: TapeEntry; stack?: boolean }) {
  return entry.kind === 'figure' ? <Figure figure={entry.figure} stack={stack} /> : <b className="font-semibold text-ink">{entry.text}</b>;
}

/**
 * Home's tapes, as revision 3 draws them: the name in small blue capitals and the figures or headlines
 * moving behind it, on the shared `Tape`. Where figures left the tape for the render, its name opens the
 * page that has them.
 */
export function HomeTape({
  name,
  href,
  entries,
  sample = false,
  still = 'wrap',
  stack = false,
  read,
}: {
  name: string;
  /** Where the tape's name goes, when the rest of what it once carried is on another page. */
  href?: string;
  entries: TapeEntry[];
  /** The whole tape is sample figures. */
  sample?: boolean;
  /** How the still row sits under reduced motion: figures wrap, headlines scroll. Held, it is always one line. */
  still?: 'wrap' | 'scroll';
  /** Two or three figures that do not fit a 320 phone's row: there the tape stands still, each name over its figure. */
  stack?: boolean;
  /** Where the figures came from and when they were read, on a still line under the tape. Left out when that is not known. */
  read?: string | null;
}) {
  const tape = (
    <Tape
      name={name}
      kind={entries.some((entry) => entry.kind === 'headline') ? 'headlines' : 'figures'}
      still={still}
      stack={stack}
      lead={
        <>
          {href ? (
            <Link href={href} className="flex min-h-11 items-center text-xs font-semibold uppercase tracking-[0.08em] text-blue-info">
              {name}
            </Link>
          ) : (
            <span className="text-xs font-semibold uppercase tracking-[0.08em] text-blue-info">{name}</span>
          )}
          {sample ? <DataMark kind="sample" /> : null}
        </>
      }
      items={entries.map((entry) => ({
        key: entryKey(entry),
        words: entryWords(entry),
        draw: (copy) => (
          <Item href={entry.kind === 'figure' ? entry.figure.href : entry.href} label={entryLabel(entry)} copy={copy} wraps={entry.kind === 'figure'} stack={stack}>
            <EntryBody entry={entry} stack={stack} />
          </Item>
        ),
      }))}
    />
  );
  if (!read) return tape;
  return (
    <div>
      {tape}
      <p data-tape-read className="mt-[4px] px-[16px] text-xs text-ink-3">{read}</p>
    </div>
  );
}
