/**
 * A working localStorage for jsdom tests. Newer Node ships its own `localStorage` global that is
 * undefined without a flag and hides jsdom's, so a test that relies on storage installs this one.
 */
export function installMemoryStorage(): void {
  const items = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => void items.delete(key),
    setItem: (key, value) => void items.set(key, String(value)),
  };
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true });
}
