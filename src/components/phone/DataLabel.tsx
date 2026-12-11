import { relativeTime } from '@/lib/format';

/**
 * The one label for content that is not live fact (phone standard section 7): a chip plus a short
 * phrase, directly under the screen title. A screen shows at most one; where several apply the
 * strongest wins (Example, then Sample, then Stale) - use `strongestLabel`. The short default
 * phrases fit one line; a long custom phrase wraps to a second line and never ends in an ellipsis.
 */
export type DataLabelKind = 'example' | 'sample' | 'stale';

const COPY: Record<DataLabelKind, { chip: string; phrase: string }> = {
  example: { chip: 'Example', phrase: 'Made-up figures' },
  sample: { chip: 'Sample', phrase: 'Demo data' },
  stale: { chip: 'Stale', phrase: 'Not updated recently' },
};

const ORDER: DataLabelKind[] = ['example', 'sample', 'stale'];

/** The single label to show when more than one applies. */
export function strongestLabel(kinds: ReadonlyArray<DataLabelKind | null | undefined | false>): DataLabelKind | null {
  return ORDER.find((kind) => kinds.includes(kind)) ?? null;
}

/**
 * The one mark (row 518, D2): Example, Sample or Stale, the same chip in the same shape and words
 * wherever a figure is not live fact - a screen label, a card header, a list heading or a row.
 * `data-mark` names which it is. Put it beside the title it qualifies, never under a long list.
 */
export const DATA_MARK_CLASS =
  'inline-flex shrink-0 items-center whitespace-nowrap rounded border border-line-strong bg-chrome px-1.5 py-0.5 font-mono text-xs font-semibold uppercase leading-none tracking-[0.1em] text-ink';

export function DataMark({ kind }: { kind: DataLabelKind }) {
  return (
    <span data-mark={kind} className={DATA_MARK_CLASS}>
      {COPY[kind].chip}
    </span>
  );
}

export function DataLabel({ kind, phrase, updatedAt }: { kind: DataLabelKind; phrase?: string; /** Stale only: ISO timestamp of the last good data, read as "Updated 3 hours ago". */ updatedAt?: string | null }) {
  const copy = COPY[kind];
  const text = phrase ?? (kind === 'stale' && updatedAt ? `Updated ${relativeTime(updatedAt)}` : copy.phrase);
  return (
    <p role="note" data-label={kind} className="mb-3 flex items-start gap-2 font-mono text-xs text-ink-2">
      <DataMark kind={kind} />
      <span className="min-w-0 py-0.5">{text}</span>
    </p>
  );
}
