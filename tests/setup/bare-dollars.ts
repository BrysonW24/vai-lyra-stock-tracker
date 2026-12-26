/**
 * Every separate piece of text under `root`, and every name a screen reader hears, that has a "$" with no country.
 * Read piece by piece: put together, "NVDA" and "$20" would read as "A$20".
 */
export function bareDollars(root: HTMLElement): string[] {
  const said: string[] = [];
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) said.push(walk.currentNode.nodeValue ?? '');
  for (const each of root.querySelectorAll('[aria-label], [title]')) said.push(each.getAttribute('aria-label') ?? '', each.getAttribute('title') ?? '');
  return said.filter((words) => /(?<!US|A)\$\s?\d/.test(words));
}
