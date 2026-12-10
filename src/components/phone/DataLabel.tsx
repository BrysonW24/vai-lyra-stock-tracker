/**
 * The one label for content that is not live fact (phone standard section 7): a chip plus a short
 * phrase, on one line, directly under the screen title. A screen shows at most one; where several
 * apply the strongest wins (Example, then Sample, then Stale) - use `strongestLabel`.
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

export function DataLabel({ kind, phrase }: { kind: DataLabelKind; phrase?: string }) {
  const copy = COPY[kind];
  return (
    <p role="note" data-label={kind} className="mb-3 flex items-center gap-2 whitespace-nowrap font-mono text-xs text-ink-2">
      <span className="rounded border border-line-strong bg-chrome px-1.5 py-0.5 font-semibold uppercase tracking-[0.1em] text-ink">{copy.chip}</span>
      <span className="truncate">{phrase ?? copy.phrase}</span>
    </p>
  );
}
