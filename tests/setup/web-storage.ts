/**
 * Newer Node versions (26 here; CI runs 24) ship their own experimental web storage on `globalThis`. In a jsdom
 * test it shadows jsdom's, and without a storage file Node's is missing or broken, so `window.localStorage` reads
 * undefined (or has no `clear`) and every test that touches storage fails locally while passing in CI.
 * This puts a plain in-memory Storage back on `window` and `globalThis` ONLY when the one there is not a working
 * Storage; where jsdom's own works (CI), nothing changes.
 */
class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.has(String(key)) ? (this.map.get(String(key)) as string) : null;
  }
  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(String(key));
  }
  setItem(key: string, value: string): void {
    this.map.set(String(key), String(value));
  }
  [name: string]: unknown;
}

function works(read: () => unknown): boolean {
  try {
    const store = read() as Partial<Storage> | undefined;
    return !!store && typeof store.clear === 'function' && typeof store.getItem === 'function' && typeof store.setItem === 'function';
  } catch {
    return false;
  }
}

if (typeof window !== 'undefined') {
  for (const name of ['localStorage', 'sessionStorage'] as const) {
    if (works(() => window[name])) continue;
    const store = new MemoryStorage();
    for (const target of [window, globalThis] as object[]) {
      Object.defineProperty(target, name, { configurable: true, enumerable: true, get: () => store });
    }
  }
}
