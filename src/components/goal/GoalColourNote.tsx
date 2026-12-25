'use client';

import { useSyncExternalStore } from 'react';
import { Notice, TextAction } from '@/components/ScreenKit';
import type { ColourNote } from '@/lib/goal-colour';

/**
 * Which meanings the reader has opened, by colour. It is kept outside the card on purpose: Home draws the goal card
 * afresh when its layout changes (a window made wider than 1100px, a tablet turned), and what the reader opened must
 * still be open in the card drawn in its place. It lasts for the visit, never longer, and is never stored.
 */
const opened = new Set<string>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function setOpen(kind: string, open: boolean): void {
  if (open) opened.add(kind);
  else opened.delete(kind);
  for (const listener of listeners) listener();
}

/** For tests: nothing is open, as on a first visit. */
export function forgetGoalColourOpen(): void {
  opened.clear();
  for (const listener of listeners) listener();
}

/**
 * The colour in the goal card (goal-monthly-v3.html, frames 7 to 9): amber or red when the reader's shares have been
 * going backwards, with the shares that took the most off, and one tap down what the colour means. When Lyra cannot
 * tell, a plain note names the share and what is missing. It is closed in the page as first drawn; only the reader's
 * own press opens the meaning, and it stays open when Home is drawn again in another layout.
 */
export function GoalColourNote({ note }: { note: ColourNote }) {
  const open = useSyncExternalStore(subscribe, () => opened.has(note.kind), () => false);
  return (
    <div data-goal-colour={note.kind} className="grid gap-[4px]">
      <Notice kind={note.kind} headline={note.headline} lines={open && note.meaning ? [...note.lines, ...note.meaning.lines] : note.lines} link={note.link} />
      {note.meaning ? (
        <p>
          <TextAction label={open ? 'Close' : note.meaning.label} expanded={open} onClick={() => setOpen(note.kind, !open)} />
        </p>
      ) : null}
    </div>
  );
}
