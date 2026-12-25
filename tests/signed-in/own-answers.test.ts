import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';

/**
 * Every copy of the app the pictures, the walk and the goal's loop use runs from one build folder, where Next saves the
 * prices it is given. Each step here is a process of its own, started with the settings that copy is started with,
 * using Next's own store.
 */
vi.mock('@playwright/test', () => ({ defineConfig: (config: unknown) => config, devices: {} }));
// The walk's config clears the last walk's report in its first process, and leaves it alone in a worker.
vi.stubEnv('TEST_WORKER_INDEX', '0');
afterAll(() => void vi.unstubAllEnvs());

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
type Env = Record<string, string>;
const copy = (env: Env, folder: string, key: string, close?: string) =>
  execFileSync(process.execPath, ['-e', COPY, folder, key, ...(close ? [close] : [])], { encoding: 'utf8', env: { ...process.env, ...env } }).trim();
const newFolder = () => mkdtempSync(path.join(tmpdir(), 'lyra-copies-'));

const configs = { pictures: await import('../../playwright.signed-in.config'), loop: await import('../../playwright.loop.config'), walk: await import('../../playwright.walk.config') };
const copies = Object.entries(configs).flatMap(([job, { default: config }]) =>
  [config.webServer ?? []].flat().filter(({ command }) => command.includes('next start')).map(({ url, env }) => ({ job, url, env: env as Env })),
);

it('finds the copies each job starts', () => {
  expect(copies.map(({ job, url }) => `${job} ${new URL(url!).port}`)).toEqual(['pictures 3044', 'pictures 3046', 'pictures 3048', 'loop 3045', 'loop 3047', 'walk 3044', 'walk 3046', 'walk 3048']);
});

describe.each(copies)('the $job copy at $url', ({ env }) => {
  it('does not read a price another copy saved', () => {
    const folder = newFolder();
    copy({}, folder, 'avgo', '398.38');
    expect(copy({}, folder, 'avgo'), 'a copy without the file reads it back').toBe('398.38');
    expect(copy(env, folder, 'avgo')).toBe('nothing saved');
  });

  it('keeps its own answers, and leaves none for another copy', () => {
    const folder = newFolder();
    expect(copy(env, folder, 'avgo', '342'), 'it keeps its own in memory').toBe('342');
    expect(copy({}, folder, 'avgo')).toBe('nothing saved');
  });
});
