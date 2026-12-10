import type { UniverseTicker } from '@/lib/universe';

/** Beside a type-ahead suggestion Lyra does not score: it will hold and price the name, nothing more yet. */
export function SuggestionNote({ stock }: { stock: UniverseTicker }) {
  if (stock.scored !== false) return null;
  return (
    // Visible words, not a hover title: Lyra holds and prices the name but does not score it yet.
    <span className="shrink-0 text-xs text-accent">priced, not scored yet</span>
  );
}
