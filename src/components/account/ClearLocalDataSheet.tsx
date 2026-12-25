'use client';

import { useEffect, useRef, useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import { CLEAR_LOCAL_REMOVES, LOCAL_COPY_LEAVES_OUT, downloadLocalCopy } from '@/lib/account';
import { containFocus, registerDialog } from '@/lib/focus-trap';
import { ActRow } from '@/components/account/ActRow';

/** The words on the copy button, the same beside the clear button and inside the sheet. */
export const DOWNLOAD_COPY_LABEL = 'Download a copy';

/** Saves the copy and says, in a line under the button, whether a file was handed over. */
export function DownloadCopyButton({ className = '', row = false }: { className?: string; row?: boolean }) {
  const [note, setNote] = useState<string | null>(null);
  const save = () =>
    setNote(
      downloadLocalCopy()
        ? 'Copy saved to your downloads as one JSON file.'
        : 'This browser would not save the file. Try again, or use another browser.',
    );
  // As a row in the Data and privacy list: a tile, the name, and the note under it.
  if (row) {
    return (
      <ActRow
        icon={Download}
        group="discover"
        name={DOWNLOAD_COPY_LABEL}
        onClick={save}
        chevron
        after={note ? <p role="status" className="pb-2 text-xs leading-snug text-ink-2">{note}</p> : null}
      />
    );
  }
  return (
    <span className="inline-flex flex-col gap-1">
      <button
        type="button"
        onClick={save}
        className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-cell border border-line-strong bg-panel px-3 py-2 text-xs font-medium text-blue-info transition hover:bg-blue-tint ${className}`}
      >
        <Download size={13} aria-hidden /> {DOWNLOAD_COPY_LABEL}
      </button>
      {note && (
        <span role="status" className="text-xs leading-snug text-ink-2">
          {note}
        </span>
      )}
    </span>
  );
}

interface ClearLocalDataSheetProps {
  /** True when this browser is the only place the book lives (Solo): nothing can bring it back. */
  onlyCopy: boolean;
  onCancel: () => void;
  onClear: () => void;
}

/**
 * The confirm for "Clear local data". It names everything the button removes, offers the copy
 * first, and keeps the clear as the last, plainly worded choice. Escape and Cancel close it.
 */
export function ClearLocalDataSheet({ onlyCopy, onCancel, onClear }: ClearLocalDataSheetProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const sheet = sheetRef.current;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const unregister = sheet ? registerDialog(sheet) : () => {};
    cancelRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel();
      else containFocus(sheet, event);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      unregister();
      opener?.focus();
    };
  }, [onCancel]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center">
      <button type="button" aria-label="Cancel" tabIndex={-1} onClick={onCancel} className="absolute inset-0 bg-black/60" />
      <div
        ref={sheetRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="clear-local-title"
        aria-describedby="clear-local-what"
        className="relative max-h-full w-full max-w-md overflow-y-auto rounded-panel border border-line-strong bg-panel-deep p-4 shadow-2xl"
      >
        <h2 id="clear-local-title" className="text-base font-semibold text-ink">
          Clear everything Lyra keeps on this device?
        </h2>
        <div id="clear-local-what">
          <p className="mt-2 text-sm leading-relaxed text-ink-2">This removes, from this browser only:</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-snug text-ink">
            {CLEAR_LOCAL_REMOVES.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <p className="mt-3 text-sm leading-relaxed text-ink-2">
            {onlyCopy
              ? 'This cannot be undone. There is no other copy unless you download one first.'
              : 'This cannot be undone on this device. What is saved to your Lyra account stays there.'}
          </p>
        </div>
        <div className="mt-3">
          <DownloadCopyButton className="w-full sm:w-auto" />
          <p className="mt-1 text-xs leading-snug text-ink-3">{LOCAL_COPY_LEAVES_OUT}</p>
        </div>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row-reverse">
          <button
            type="button"
            onClick={onClear}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-cell border border-negative/40 bg-negative/10 px-3 py-2 text-sm font-medium text-negative transition hover:bg-negative/15"
          >
            <Trash2 size={14} aria-hidden /> Clear everything
          </button>
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-11 items-center justify-center rounded-cell border border-line-strong bg-panel px-3 py-2 text-sm font-medium text-ink"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
