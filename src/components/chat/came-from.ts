import { figureName } from '@/components/economy/figure-words';
import { stockOnPage } from '@/lib/ai/asked-names';
import { OTHER_PAGE, pagePattern } from '@/lib/page-pattern';
import { surfaceLabelFor } from '@/lib/surfaces';
import { rememberedPage } from './ask-from';

/** The page Ask was opened from, in the Ask page's words. */
export interface CameFrom {
  path: string;
  /** As it reads after "From": "NVDA", "Inflation", "Calendar". */
  name: string;
  /** The stock the page is about, or null. */
  symbol: string | null;
  pageFigures: boolean;
}

/** Null for a page that says nothing about the question: Home, and an address Lyra has no page for. */
export function cameFrom(): CameFrom | null {
  const page = rememberedPage();
  if (!page || page.path === '/' || pagePattern(page.path) === OTHER_PAGE) return null;
  const symbol = stockOnPage(page.path);
  const figure = /^\/economy\/([^/]+)$/.exec(page.path)?.[1];
  return { ...page, symbol, name: symbol ?? (figure ? figureName(figure) : null) ?? surfaceLabelFor(page.path) };
}
