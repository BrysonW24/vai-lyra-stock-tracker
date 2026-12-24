import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

export type Sample = { address: string; usedIn: string[] };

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
    // Built from a variable, so it cannot be read here; or a page the test draws itself.
    if (address.includes('${') || source.includes(`**${pathname}'`)) continue;
    if (isAPage(pathname, routes) || /goto\($/.test(source.slice(0, match.index))) found.add(address);
  }
  return [...found];
}

/**
 * Every address the browser tests write out, read from the tests themselves so that a new one is covered at once. A
 * page that is not there still answers and draws, and most checks pass on it: /ipos/SPCX was one for a week.
 */
export function sampleAddresses(routes: readonly string[], folders = ['tests/e2e', 'tests/signed-in']): Sample[] {
  const usedIn = new Map<string, string[]>();
  for (const folder of folders) {
    for (const name of readdirSync(path.join(process.cwd(), folder)).filter((file) => file.endsWith('.ts')).sort()) {
      for (const address of addressesIn(readFileSync(path.join(process.cwd(), folder, name), 'utf8'), routes)) usedIn.set(address, [...(usedIn.get(address) ?? []), name]);
    }
  }
  return [...usedIn].map(([address, files]) => ({ address, usedIn: files })).sort((a, b) => a.address.localeCompare(b.address));
}
