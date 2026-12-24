import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { addressesIn, opensPages } from './addresses-in';

export type Sample = { address: string; usedIn: string[] };

/**
 * Every address the browser tests write out, read from the tests themselves so that a new one is covered at once. A
 * page that is not there still answers and draws, and most checks pass on it: /ipos/SPCX was one for a week.
 */
export function sampleAddresses(routes: readonly string[], folders = ['tests/e2e', 'tests/signed-in']): Sample[] {
  const usedIn = new Map<string, string[]>();
  for (const folder of folders) {
    for (const name of readdirSync(path.join(process.cwd(), folder)).filter(opensPages).sort()) {
      for (const address of addressesIn(readFileSync(path.join(process.cwd(), folder, name), 'utf8'), routes)) usedIn.set(address, [...(usedIn.get(address) ?? []), name]);
    }
  }
  return [...usedIn].map(([address, files]) => ({ address, usedIn: files })).sort((a, b) => a.address.localeCompare(b.address));
}
