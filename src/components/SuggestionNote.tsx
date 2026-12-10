import type { UniverseTicker } from '@/lib/universe';

/** Beside a type-ahead suggestion Lyra does not score: it will hold and price the name, nothing more yet. */
export function SuggestionNote({ stock }: { stock: UniverseTicker }) {
  if (stock.scored !== false) return null;
  return (
    <span className="shrink-0 text-[9px] text-accent" title="Lyra will hold and price this name, but does not score it yet.">
      priced, not scored yet
    </span>
  );
}
