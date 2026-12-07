/**
 * A tab left open across a deploy asks for page files that no longer exist, and the page breaks.
 * One full reload fetches the new ones. This decides when that reload is allowed, so it can never loop:
 *
 * - a marker is set before reloading; while it is there, no second reload;
 * - the marker is cleared only after a page has stayed up for a while with no such error;
 * - whatever happens, a tab reloads itself at most MAX_RELOADS times.
 *
 * Without sessionStorage there is nothing to remember a reload by, so none happens.
 */
const MARKER = 'lyra:chunk-reload';
const COUNT = 'lyra:chunk-reload-count';
export const MAX_RELOADS = 3;
/** How long a page must stay up before the next missing file may reload it again. */
export const SETTLED_MS = 30_000;

const CHUNK_MESSAGE = /Loading (CSS )?chunk [^ ]+ failed|Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed/i;

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

let failedThisLoad = false;

export function isChunkLoadError(error: unknown): boolean {
  const { name, message } = (error ?? {}) as { name?: unknown; message?: unknown };
  return name === 'ChunkLoadError' || (typeof message === 'string' && CHUNK_MESSAGE.test(message));
}

/** True once per broken page: the caller should reload now. */
export function claimReload(error: unknown, storage: () => Store = () => window.sessionStorage): boolean {
  if (!isChunkLoadError(error)) return false;
  failedThisLoad = true;
  try {
    const store = storage();
    const used = Number(store.getItem(COUNT) ?? 0);
    if (store.getItem(MARKER) || used >= MAX_RELOADS) return false;
    store.setItem(MARKER, '1');
    store.setItem(COUNT, String(used + 1));
    // A browser can accept a write and keep nothing; reload only if the marker really stayed.
    return store.getItem(MARKER) === '1';
  } catch {
    return false;
  }
}

/** Called once a page has stayed up for SETTLED_MS. */
export function clearAfterGoodLoad(storage: () => Store = () => window.sessionStorage): void {
  if (failedThisLoad) return;
  try {
    storage().removeItem(MARKER);
  } catch {
    /* nothing was remembered, so there is nothing to clear */
  }
}

export function resetChunkReloadForTests(): void {
  failedThisLoad = false;
}
