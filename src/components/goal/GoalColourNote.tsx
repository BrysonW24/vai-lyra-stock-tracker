'use client';

import { useState } from 'react';
import { Notice, TextAction } from '@/components/ScreenKit';
import type { ColourNote } from '@/lib/goal-colour';

/**
 * The colour in the goal card (goal-monthly-v3.html, frames 7 to 9): amber or red when the reader's shares have been
 * going backwards, with the shares that took the most off, and one tap down what the colour means. When Lyra cannot
 * tell, a plain note names the share and what is missing. It is in the page as first drawn; only the reader's own
 * press opens the meaning.
 */
export function GoalColourNote({ note }: { note: ColourNote }) {
  const [open, setOpen] = useState(false);
  return (
    <div data-goal-colour={note.kind} className="grid gap-[4px]">
      <Notice kind={note.kind} headline={note.headline} lines={open && note.meaning ? [...note.lines, ...note.meaning.lines] : note.lines} link={note.link} />
      {note.meaning ? (
        <p>
          <TextAction label={open ? 'Close' : note.meaning.label} expanded={open} onClick={() => setOpen((was) => !was)} />
        </p>
      ) : null}
    </div>
  );
}
