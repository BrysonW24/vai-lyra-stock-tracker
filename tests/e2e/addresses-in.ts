/**
 * Whether a file in the test folders drives a browser or serves one that does. A plain unit test beside them opens no
 * page, so the addresses in it are made up.
 */
export function opensPages(file: string): boolean {
  return file.endsWith('.ts') && !file.endsWith('.test.ts');
}

/** Whether an address has the shape of one of the app's pages: its own name, or a dynamic page with the blanks filled. */
function isAPage(pathname: string, routes: readonly string[]): boolean {
  const parts = pathname.replace(/(.)\/$/, '$1').split('/');
  return routes.some((route) => {
    const wanted = route.split('/');
    return wanted.length === parts.length && wanted.every((part, i) => part.startsWith('[') || part === parts[i]);
  });
}

/** The addresses one test file writes out: each it opens, and each that has the shape of a page. */
export function addressesIn(source: string, routes: readonly string[]): string[] {
  const found = new Set<string>();
  for (const match of source.matchAll(/(['"`])(\/[^'"`\s]*)\1/g)) {
    const address = match[2];
    const pathname = address.split(/[?#]/)[0];
    // Built from a variable or with a blank unfilled, so it names no one page; or a page the test draws itself.
    if (address.includes('${') || pathname.includes('[') || source.includes(`**${pathname}'`)) continue;
    if (isAPage(pathname, routes) || /goto\($/.test(source.slice(0, match.index))) found.add(address);
  }
  return [...found];
}
