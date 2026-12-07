/** One quiet line where a tape would be, saying why there is nothing to stream. */
export function TapeNote({ label, text }: { label: string; text: string }) {
  return (
    <div className="terminal-panel flex items-center gap-2 rounded-panel px-3 py-1.5">
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-ink-dim" />
      <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-3">{label}</span>
      <span className="text-[11px] text-ink-dim">{text}</span>
    </div>
  );
}
