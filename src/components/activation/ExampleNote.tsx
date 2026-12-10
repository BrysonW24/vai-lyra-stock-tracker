/** Sits right above the figures in a setup scene: they are invented, and must say so. */
export function ExampleNote() {
  return (
    <p className="mb-3 flex items-center justify-center gap-2 whitespace-nowrap font-mono text-[11px] text-ink-2">
      <span className="rounded border border-line-strong bg-chrome px-1.5 py-0.5 font-semibold uppercase tracking-[0.14em] text-ink">
        Example
      </span>
      <span className="whitespace-nowrap">Made-up figures</span>
    </p>
  );
}
