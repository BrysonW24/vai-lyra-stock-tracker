import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { claimReload, clearAfterGoodLoad, fileIsGone, isChunkLoadError, MAX_RELOADS, resetChunkReloadForTests } from '../chunk-reload';

const memory = () => {
  const map = new Map<string, string>();
  const store = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) };
  return () => store;
};
const missing = Object.assign(new Error('Loading chunk 4821 failed.'), { name: 'ChunkLoadError' });

beforeEach(() => resetChunkReloadForTests());

describe('reloading a page whose files are gone', () => {
  it('knows a missing file from an ordinary error', () => {
    expect(isChunkLoadError(missing)).toBe(true);
    expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: https://x/y.js'))).toBe(true);
    expect(isChunkLoadError(new Error('Cannot read properties of undefined'))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
  });

  it('reloads once, and not again while the page keeps failing', () => {
    const store = memory();
    expect(claimReload(missing, store)).toBe(true);
    resetChunkReloadForTests(); // the reload: a fresh page, same tab
    expect(claimReload(missing, store)).toBe(false);
    clearAfterGoodLoad(store); // the timer fires on the page that failed: the marker stays
    expect(claimReload(missing, store)).toBe(false);
  });

  it('may reload again after a good load, but never more than the cap in one tab', () => {
    const store = memory();
    let reloads = 0;
    for (let i = 0; i < 10; i++) {
      if (claimReload(missing, store)) reloads++;
      resetChunkReloadForTests();
      clearAfterGoodLoad(store);
    }
    expect(reloads).toBe(MAX_RELOADS);
  });

  it('never reloads when the tab cannot remember it did', () => {
    const blocked = () => {
      throw new Error('denied');
    };
    expect(claimReload(missing, blocked)).toBe(false);
    const forgets = () => ({ getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
    expect(claimReload(missing, forgets)).toBe(false);
  });

  describe('with no connection', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('keeps the page, and spends nothing: once back online the one reload is still there', () => {
      const store = memory();
      vi.stubGlobal('navigator', { onLine: false });
      expect(claimReload(missing, store)).toBe(false);
      vi.stubGlobal('navigator', { onLine: true });
      expect(claimReload(missing, store)).toBe(true);
    });

    it('reloads as before when the browser does not say', () => {
      vi.stubGlobal('navigator', {});
      expect(claimReload(missing, memory())).toBe(true);
    });
  });

  it('leaves other errors to the error page', () => {
    expect(claimReload(new Error('boom'), memory())).toBe(false);
  });
});

describe('whether the file is really gone', () => {
  const FILE = 'https://x.test/_next/static/chunks/7819-abc.js';
  const failure = Object.assign(new Error('Loading chunk 7819 failed.'), { name: 'ChunkLoadError', request: FILE });
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['the server no longer has it', async () => new Response(null, { status: 404 }), true],
    ['it is still there', async () => new Response(null, { status: 200 }), false],
    ['nobody answers', async () => { throw new TypeError('Load failed'); }, false],
  ])('%s', async (_, answer, gone) => {
    const asked = vi.fn(answer);
    vi.stubGlobal('fetch', asked);
    expect(await fileIsGone(failure)).toBe(gone);
    expect(asked).toHaveBeenCalledWith(FILE, { method: 'HEAD', cache: 'no-store' });
  });

  it('an error that names no file is taken at its word', async () => {
    expect(await fileIsGone(new Error('Loading chunk 5 failed.'))).toBe(true);
  });
});
