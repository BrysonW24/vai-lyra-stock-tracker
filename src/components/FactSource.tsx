import { ExternalLink } from 'lucide-react';
import type { SourcedFact } from '@/lib/finance-facts';

// A link on its own line: 44px to a finger and at phone width, the size of its words to a mouse.
const SOURCE_LINK =
  'inline-flex min-h-7 items-center gap-1 text-blue-info underline underline-offset-2 hover:text-ink max-md:min-h-11 max-md:min-w-11 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11';

/** The page a fact was checked against, as a link. `copy` is a moving tape's second copy: out of the Tab order. */
export function FactSource({ fact, copy = false }: { fact: SourcedFact; copy?: boolean }) {
  return (
    <a href={fact.url} target="_blank" rel="noopener noreferrer" tabIndex={copy ? -1 : undefined} className={SOURCE_LINK}>
      {fact.source}
      <ExternalLink size={12} aria-hidden />
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}
