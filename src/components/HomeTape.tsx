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
function Item({ href, label, copy, wraps, children }: { href: string; label: string; copy?: boolean; wraps?: boolean; children: ReactNode }) {
  const hidden = { 'aria-hidden': copy || undefined, tabIndex: copy ? -1 : undefined };
  // The loop's copy is only for the moving run: under reduced motion each entry shows once.
  const look = copy ? `${ITEM} motion-reduce:hidden` : wraps ? `${ITEM} ${FIGURE_ITEM}` : ITEM;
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
// The sample mark is a word too.
const entryWords = (entry: TapeEntry) =>
  entry.kind === 'figure'
    ? [entry.figure.name, entry.figure.value, entry.figure.sample ? 'Sample' : '', typeof entry.figure.move === 'number' ? formatMove(entry.figure.move) : '', entry.figure.when ?? ''].filter(Boolean).join(' ')
    : entry.text;

function EntryBody({ entry }: { entry: TapeEntry }) {
  return entry.kind === 'figure' ? <Figure figure={entry.figure} /> : <b className="font-semibold text-ink">{entry.text}</b>;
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
  /** Where the figures came from and when they were read, on a still line under the tape. Left out when that is not known. */
  read?: string | null;
}) {
  const tape = (
    <Tape
      name={name}
      kind={entries.some((entry) => entry.kind === 'headline') ? 'headlines' : 'figures'}
      still={still}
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
          <Item href={entry.kind === 'figure' ? entry.figure.href : entry.href} label={entryLabel(entry)} copy={copy} wraps={entry.kind === 'figure'}>
            <EntryBody entry={entry} />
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
