import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The copies of the app the pictures are taken from run from one build folder, where Next saves the prices it is given.
 * Each step here is a process of its own, as each copy is, using Next's own store.
 */
const ALONE = path.resolve('tests/signed-in/nothing-outside.cjs');
const COPY = `
  const [folder, key, close] = process.argv.slice(1);
  const nextFs = require('next/dist/server/lib/node-fs-methods').nodeFs;
  const Store = require('next/dist/server/lib/incremental-cache/file-system-cache').default;
  const store = () => new Store({ fs: nextFs, flushToDisk: true, serverDistDir: folder + '/server', revalidatedTags: [], maxMemoryCacheSize: 1e6, _requestHeaders: {} });
  (async () => {
    if (close) await store().set(key, { kind: 'FETCH', data: { headers: {}, body: close, status: 200, url: '' }, revalidate: 600 }, { fetchCache: true, tags: [] });
    const kept = await store().get(key, { kind: 'FETCH', tags: [], softTags: [] });
    console.log(kept?.value?.data?.body ?? 'nothing saved');
  })();
`;
const copy = (folder: string, key: string, { close, alone = false }: { close?: string; alone?: boolean } = {}) =>
  execFileSync(process.execPath, [...(alone ? ['--require', ALONE] : []), '-e', COPY, folder, key, ...(close ? [close] : [])], { encoding: 'utf8' }).trim();
const newFolder = () => mkdtempSync(path.join(tmpdir(), 'lyra-copies-'));

describe('the copy of the app the chart pictures are taken from', () => {
  it('does not read a price another copy saved', () => {
    const folder = newFolder();
    copy(folder, 'avgo', { close: '398.38' });
    expect(copy(folder, 'avgo'), 'an ordinary copy reads it back').toBe('398.38');
    expect(copy(folder, 'avgo', { alone: true })).toBe('nothing saved');
  });

  it('keeps its own answers to itself', () => {
    const folder = newFolder();
    expect(copy(folder, 'splits', { close: 'none', alone: true }), 'it keeps its own in memory').toBe('none');
    expect(copy(folder, 'splits')).toBe('nothing saved');
    expect(readdirSync(path.join(folder, 'cache', 'fetch-cache'))).toEqual([]);
  });
});
